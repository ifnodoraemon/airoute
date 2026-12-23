import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import RotateKey from './RotateKey';
import { apiJSON } from '../../api/client';

vi.mock('../../api/client', () => ({ apiJSON: vi.fn() }));

it('only activates after explicit confirmation and allows early revocation', async () => {
  apiJSON.mockResolvedValueOnce({ data: { key: 'synthetic-once' } })
    .mockResolvedValueOnce({ data: { retire_at: Math.floor(Date.now() / 1000) + 3600 } })
    .mockResolvedValueOnce({ data: { retire_at: 0 } });
  render(<RotateKey id={8} isZh />);
  fireEvent.click(screen.getByText('轮换'));
  fireEvent.click(screen.getByText('生成新密钥'));
  await screen.findByText('synthetic-once');
  expect(apiJSON).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('已保存，启用新密钥'));
  await screen.findByText('新密钥已启用');
  expect(screen.queryByText('synthetic-once')).toBeNull();
  expect(JSON.parse(apiJSON.mock.calls[1][1].body)).toMatchObject({ action: 'confirm', grace_seconds: 3600 });
  fireEvent.click(screen.getByText('立即停用旧密钥'));
  await screen.findByText('旧密钥已失效');
});
