"""Run the gateway E2E suite with local images only, on a private Docker network."""
import argparse
import json
import os
from pathlib import Path
import secrets
import signal
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
GO = shutil.which("go") or "/usr/local/go/bin/go"
NGINX = "nginx:alpine"
NETWORK = "airoute-e2e-" + secrets.token_hex(6)
CONTAINERS = []


def docker(*args, check=True):
    result = subprocess.run(["docker", "--host=unix:///var/run/docker.sock", *args],
                            text=True, stdout=subprocess.PIPE, check=check)
    return result.stdout.strip()


def start(alias, image, *options, command=()):
    cid = docker("run", "--pull=never", "--rm", "-d", "--network", NETWORK,
                 "--network-alias", alias, *options, image, *command)
    CONTAINERS.append(cid)
    return cid


def ready(cid, *cmd):
    for _ in range(120):
        if subprocess.run(["docker", "--host=unix:///var/run/docker.sock", "exec", cid, *cmd],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
            return
        if not docker("ps", "-q", "--filter", "id=" + cid):
            break
        time.sleep(.25)
    raise RuntimeError("not ready: " + cmd[0])


def fixtures(tmp, browser):
    config = (ROOT / "configs/config.yaml").read_text()
    channels = [dict(name=name, type="openai", base_url=f"http://mock:{9000+i}",
                     api_key="local-only", models=["gpt-4o"], protocols=["openai_chat"],
                     priority=i, weight=1, timeout_seconds=4)
                for i, name in enumerate(["primary", "backup"], 1)]
    if browser:
        config = config.replace("allow_registration: false", "allow_registration: true")
        config = config.replace("initial_user_balance: 0", "initial_user_balance: 10")
        channels.append(dict(name="media", type="openai", base_url="http://mock:9003",
                             api_key="local-only", models=["deepseek-reasoner", "text-embedding-3-small"],
                             protocols=["openai_chat", "embeddings"], priority=1, weight=1, timeout_seconds=4))
    (tmp / "gateway.yaml").write_text(config.replace("channels: []", "channels: " + json.dumps(channels)))
    (tmp / "mock.conf").write_text("""
log_format drill '$server_port $request_method $uri $status';
access_log /dev/stdout drill;
server {
    listen 9001;
    default_type application/json;
    location = /v1/chat/completions { return 503 '{"error":{"message":"local outage"}}'; }
}
server {
    listen 9002;
    default_type application/json;
    location = /v1/chat/completions {
        return 200 '{"id":"chatcmpl-drill","object":"chat.completion","model":"gpt-4o","choices":[{"index":0,"message":{"role":"assistant","content":"backup-ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":100,"completion_tokens":20,"total_tokens":120}}';
    }
}
""" + ((ROOT / "tests/browser/media.conf").read_text() if browser else ""))


def cluster(tmp, browser):
    password = secrets.token_hex(20)
    pg = start("pg", "postgres:16-alpine", "-e", "POSTGRES_PASSWORD=" + password,
               "--tmpfs", "/var/lib/postgresql/data")
    redis = start("redis", "redis:7-alpine")
    mock = start("mock", NGINX, "-v", f"{tmp}/mock.conf:/etc/nginx/conf.d/default.conf:ro")
    ready(pg, "pg_isready", "-h", "127.0.0.1", "-U", "postgres")
    ready(redis, "redis-cli", "ping")
    secret = secrets.token_hex(32)
    subnet = docker("network", "inspect", "-f", "{{(index .IPAM.Config 0).Subnet}}", NETWORK)
    nodes = []
    for alias in ["gateway-1", "gateway-2"]:
        node = start(alias, NGINX, "-v", f"{tmp}:/fixture:ro", "--entrypoint=/fixture/airoute",
                     "-e", "GATEWAY_ADMIN_SECRET=" + secret, "-e", "GATEWAY_ADMIN_PASSWORD=" + password,
                     "-e", f"DATABASE_URL=postgres://postgres:{password}@pg/postgres?sslmode=disable",
                     "-e", "GATEWAY_ADMIN_ALLOWED_IPS=" + subnet,
                     "-e", "REDIS_URL=redis://redis:6379/0",
                     command=("server", "-config", "/fixture/gateway.yaml"))
        nodes.append(node)
        ready(node, "wget", "-qO-", "http://127.0.0.1:8080/health")
    edge = start("edge", NGINX, "-v", f"{ROOT}/deploy/nginx-compose.conf:/etc/nginx/conf.d/default.conf:ro")
    ready(edge, "wget", "-qO-", "http://127.0.0.1/health")
    clients = docker("exec", redis, "redis-cli", "client", "list")
    if len({line.split("addr=")[1].split(":")[0] for line in clients.splitlines() if "addr=" in line}) < 3:
        raise RuntimeError("both gateways must connect to Redis")

    if browser:
        ip = docker("inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", edge)
        subprocess.run(["node", "tests/browser/console.cjs"], cwd=ROOT, check=True, timeout=180,
                       env=dict(os.environ, AIROUTE_BROWSER_URL="http://" + ip, AIROUTE_BROWSER_PASS=password))
        return

    def suite(node_urls, *flags):
        result = subprocess.run([
            "docker", "--host=unix:///var/run/docker.sock", "run", "--rm", "--pull=never",
            "--network", NETWORK, "-v", f"{tmp}:/fixture:ro", "--entrypoint=/fixture/suite",
            "-e", "AIROUTE_E2E_ISOLATED=1", "-e", "AIROUTE_URL=http://edge", "-e", "AIROUTE_ADMIN_PASS=" + password,
            "-e", "AIROUTE_E2E_NODES=" + node_urls,
            "-e", "AIROUTE_E2E_EXPECT_REPLY=backup-ok", NGINX, "-test.v", "-test.timeout=90s", *flags])
        if result.returncode:
            print(docker("exec", pg, "psql", "-U", "postgres", "-c",
                "select trace_id,channel,status_code,total_tokens,cost_units from usage_logs limit 5; select count(*) from billing_usage_journal; select count(*) from billing_settlements;", check=False))
            for query in [("xinfo","groups","airoute:stream:logs"), ("xlen","airoute:stream:dead")]:
                print(docker("exec", redis, "redis-cli", *query, check=False))
            for cid in nodes:
                if cid in CONTAINERS:
                    for line in docker("logs",cid,check=False).splitlines():
                        if "WARN" in line or "ERROR" in line or "/v1/chat/completions" in line:
                            print(line[:400])
            raise RuntimeError("isolated cluster suite failed")

    suite("http://gateway-1:8080,http://gateway-2:8080")
    # Check actual business traffic through the existing edge with one node down.
    docker("stop", "-t", "10", nodes[0])
    CONTAINERS.remove(nodes[0])
    start_time = time.monotonic()
    suite("http://gateway-2:8080", "-test.run=^TestE2E_KeyGovernanceAndCompletion$")
    print(f"Single-node login, inference, reconciliation and revocation took {time.monotonic()-start_time:.2f}s", flush=True)
    attempts = [line for line in docker("logs", mock).splitlines() if " POST /v1/chat/completions " in line]
    print("Upstream attempts:", attempts, flush=True)
    if attempts != ["9001 POST /v1/chat/completions 503", "9002 POST /v1/chat/completions 200"] * 2:
        raise RuntimeError("missing primary failure or backup success")


def main(tmp, browser=False):
    env = dict(os.environ, CGO_ENABLED="0", GOPROXY="off")
    subprocess.run([GO, "build", "-o", tmp / "airoute", "./cmd/airoute"], cwd=ROOT, env=env, check=True)
    if not browser:
        subprocess.run([GO, "test", "-c", "-tags=e2e", "-o", tmp / "suite", "./tests/e2e"], cwd=ROOT, env=env, check=True)
    fixtures(tmp, browser)
    docker("network", "create", "--internal", NETWORK)
    try:
        cluster(tmp, browser)
    except Exception:
        for cid in CONTAINERS[2:]:
            print(docker("logs", "--tail=5", cid, check=False))
        raise
    finally:
        if CONTAINERS:
            docker("stop", "-t", "2", *CONTAINERS, check=False)
        docker("network", "rm", NETWORK, check=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", action="store_true", help="Run Chromium against the disposable cluster")
    args = parser.parse_args()
    signal.signal(signal.SIGTERM, lambda *_: exit(1))
    with tempfile.TemporaryDirectory(prefix=NETWORK) as directory:
        main(Path(directory), args.browser)
