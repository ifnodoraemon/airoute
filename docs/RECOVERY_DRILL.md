# 数据库定期备份与恢复验账

使用 Python 3.11 以上版本运行 `scripts/recovery.py`。每次备份生成一个独立文件和对应的 SHA-256 校验文件。脚本不会连接线上数据库写入，也不替换正在运行的实例。备份中包含凭据、个人信息和发票，应使用加密磁盘、限制读取权限，另存到受控的异地存储。

## 创建快照

SQLite 使用只读连接和在线备份接口，保留 WAL 中已提交的内容。

```sh
python3 scripts/recovery.py --sqlite /var/lib/airoute/gateway.db --directory /var/lib/airoute-backups
```

Docker PostgreSQL 使用指定容器内的 pg_dump，需具有该数据库的本地备份权限。验收使用本地已有的 17 版镜像，恢复到独立无网络容器的内存盘。先确认可用内存及镜像版本。演练容器退出后自动清理。

```sh
python3 scripts/recovery.py --postgres airoute-postgres --database airoute --user airoute --directory /var/lib/airoute-backups
```

## 复验与恢复

运行 `python3 scripts/recovery.py --verify /path/to/snapshot.dump` 或传入 .sqlite，旁边需要保留同名 .sha256。只验证可信来源的快照。系统检查钱包余额与最后流水、流水连续性、组织累计费用与归属记录、支付金额范围及未关联预留或结算的消费日志。出现非零差异时命令失败，请保留上一个通过验证的快照并调查，不要通过手工清账消除差异。检查不包含未进入数据库的外部支付、Redis 消息及本地溢出文件。

实际恢复时先隔离旧节点和写入流量。将已验证的 SQLite 文件复制到新空目录，或在新建空 PostgreSQL 库中用 pg_restore --exit-on-error --no-owner --no-acl 恢复。使用匹配版本的程序、独立测试 Redis、禁用对外通知和支付的恢复环境检查余额、组织费用、账单和服务可用性。核对快照截止时间后的订单、消费及待处理任务，按业务幂等标识逐项确认，再切换入口。旧库保留到复核完成。

## 定时执行与留存

`deploy/recovery/` 提供 systemd service、timer 和环境文件示例，默认每天本地时间 02:30 起随机延后不超过 10 分钟。将脚本部署到 /opt/airoute/scripts，按实际服务账号、数据源和备份目录配置 /etc/airoute/backup.env。将 service 和 timer 安装到 systemd 系统单元目录后，先手工启动一次 service 检查输出，再启用 timer。Docker 模式要求受信任的执行身份，不应为此给普通网关账号额外授予 Docker 控制权限。模板没有在本次开发中安装或启动。

脚本不自动删除历史备份。建议由备份存储按企业保留策略管理生命周期，删除前验证至少一份异地副本可恢复。钱包流水及企业账务证据保留在数据库内。管理操作可在系统日志页进行逻辑归档。数据库快照不包含 Helm Secret、SMTP 凭据配置、外部对象存储或上游视频文件，应分别纳入恢复计划。

## 离线回归

运行 `python3 scripts/test_recovery.py`。测试构造临时 WAL 数据库，确认快照可单独打开，拒绝额外的 WAL、校验值变化以及五种人为引入的账务差异。定时执行前应手工验证目标路径可写、备份文件实际可读，且异常退出会触发值班告警。备份目录不得与应用的实时数据库目录混用。
