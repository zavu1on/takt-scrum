import { describe, expect, it } from 'vitest';
import { ResetPasswordMessage } from '../../domain/mail-message.js';
import { InMemoryMailTransport } from '../../testing/in-memory-mail-transport.js';
import { DeliverMailUseCase } from './deliver-mail.use-case.js';

const message = new ResetPasswordMessage('anna@example.com', 'https://takt.local/reset/abc');

describe('DeliverMailUseCase', () => {
  it('sends the rendered mail through the transport', async () => {
    const transport = new InMemoryMailTransport();

    await new DeliverMailUseCase(transport).execute(message);

    expect(transport.sent).toEqual([message.render()]);
    expect(transport.sent[0]).toMatchObject({
      to: 'anna@example.com',
      subject: 'Восстановление пароля в Takt',
    });
  });

  it('lets the transport error through so the queue can retry', async () => {
    const transport = new InMemoryMailTransport({ failTimes: 1 });
    const useCase = new DeliverMailUseCase(transport);

    await expect(useCase.execute(message)).rejects.toThrow('Mail server is unavailable');
    await useCase.execute(message);

    expect(transport.sent).toHaveLength(1);
  });

  it('keeps failing when the transport always fails', async () => {
    const transport = new InMemoryMailTransport({ failTimes: 'always' });
    const useCase = new DeliverMailUseCase(transport);

    await expect(useCase.execute(message)).rejects.toThrow('Mail server is unavailable');
    await expect(useCase.execute(message)).rejects.toThrow('Mail server is unavailable');
    expect(transport.sent).toEqual([]);
  });
});
