import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AuthPage from '../AuthPage';
import LoginModal from '../LoginModal';
import AccountManageModal from '../AccountManageModal';

const response = data => ({ ok: true, json: async () => ({ code: 0, data }) });
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => vi.unstubAllGlobals());

it.each([AuthPage, LoginModal])('recovers a password from %s', async Component => {
  const request = vi.fn(async () => response({ allow_registration: false }));
  vi.stubGlobal('fetch', request);
  render(<Component isOpen onClose={vi.fn()} lang="zh" />);
  fireEvent.click(screen.getByText('忘记密码？'));
  fill('已验证邮箱', 'test@example.invalid');
  fireEvent.click(screen.getByText('发送找回验证码'));
  await screen.findByText('重置密码');
  expect(request).toHaveBeenCalledWith('/api/v1/auth/forgot-password', expect.objectContaining({
    body: JSON.stringify({ email: 'test@example.invalid' }),
  }));
  fill('邮箱验证码', '1234');
  fill(/新密码（/, 'password-1234');
  fill('确认新密码', 'password-1234');
  fireEvent.click(screen.getByText('重置密码'));
  await screen.findByText(/所有旧会话已失效/);
  expect(request).toHaveBeenLastCalledWith('/api/v1/auth/reset-password', expect.objectContaining({
    body: JSON.stringify({ email: 'test@example.invalid', code: '1234', new_password: 'password-1234' }),
  }));
  fireEvent.click(screen.getByText('返回登录'));
  expect(screen.getByText('忘记密码？')).toBeTruthy();
});

function settings(data) {
  const request = vi.fn(async () => response({
    kind: 'local', username: 'alice', email: 'alice@example.invalid',
    can_verify: true, verified: true, balance_units: '0', ...data,
  }));
  const closed = vi.fn();
  render(<AccountManageModal isOpen adminUser={{ username: 'alice' }} onClose={vi.fn()}
    adminFetch={request} onPasswordChanged={closed} />);
  fireEvent.click(screen.getByText('数据与注销'));
  return { request, closed };
}

it('requires a deliberate closure with both factors', async () => {
  const { request, closed } = settings({ can_close: true });
  fireEvent.click(await screen.findByText('注销账号'));
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('发送邮箱验证码'));
  await screen.findByText(/验证码已发送/);
  fill('邮箱验证码', 'test-code');
  fill('当前密码', 'current');
  fill(/输入用户名确认注销/, 'alice');
  fireEvent.click(screen.getByText('永久注销账号'));
  await waitFor(() => expect(closed).toHaveBeenCalledOnce());
  expect(request).toHaveBeenLastCalledWith('/api/v1/user/account/close', expect.objectContaining({
    body: JSON.stringify({ code: 'test-code', password: 'current', confirm: 'alice' }),
  }));
});

it.each([{ balance_units: '-1' }, { balance_units: '1' }, { pending: true }])('routes unresolved accounts to support %o', async data => {
  settings(data);
  await screen.findByText(/请联系管理员/);
  expect(screen.queryByText('注销账号')).toBeNull();
  expect(screen.getByText('导出个人数据')).toBeTruthy();
});

it('verifies the recovery address and initiates a personal JSON download', async () => {
  const { request } = settings({ verified: false });
  fireEvent.click(await screen.findByText('验证找回邮箱'));
  fireEvent.click(screen.getByText('发送邮箱验证码'));
  await screen.findByText(/验证码已发送/);
  expect(request).toHaveBeenCalledWith('/api/v1/user/account/code', expect.objectContaining({
    body: JSON.stringify({ purpose: 'verify' }),
  }));
  fill('邮箱验证码', 'verification-code');
  fill('当前密码', 'current');
  fireEvent.click(screen.getByText('确认验证'));
  await screen.findByText('邮箱已验证。');
  expect(request).toHaveBeenCalledWith('/api/v1/user/account/verify', expect.objectContaining({
    body: JSON.stringify({ code: 'verification-code', password: 'current' }),
  }));
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const url = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:account');
  request.mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['{}']) });
  try {
    fireEvent.click(screen.getByText('导出个人数据'));
    await waitFor(() => expect(clicked).toHaveBeenCalledOnce());
    expect(clicked.mock.instances[0].download).toBe('airoute-account.json');
    expect(request).toHaveBeenLastCalledWith('/api/v1/user/account/export', {});
  } finally {
    clicked.mockRestore();
    url.mockRestore();
  }
});

it('supports unverified local password closure', async () => {
  const { request, closed } = settings({
    verified: false, can_close: true, close_requires_code: false, close_requires_password: true,
  });
  fireEvent.click(await screen.findByText('注销账号'));
  expect(screen.queryByText('发送邮箱验证码')).toBeNull();
  fill('当前密码', 'current');
  fill(/输入用户名确认注销/, 'alice');
  fireEvent.click(screen.getByText('永久注销账号'));
  await waitFor(() => expect(closed).toHaveBeenCalledOnce());
  expect(request).toHaveBeenLastCalledWith('/api/v1/user/account/close', expect.objectContaining({
    body: JSON.stringify({ password: 'current', confirm: 'alice' }),
  }));
});

it('gates OAuth self-service closure behind fresh login', async () => {
  settings({
    kind: 'oauth', username: 'gh_1', can_close: true,
    close_requires_code: false, close_requires_password: false,
    close_requires_fresh_login: true, fresh_login: false,
  });
  await screen.findByText(/15 分钟内完成注销确认/);
  expect(screen.queryAllByText('注销账号').length).toBe(0);
});
