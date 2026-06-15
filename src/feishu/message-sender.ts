import { Client } from '@larksuiteoapi/node-sdk';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

let client: Client | null = null;

function getClient(): Client {
  if (!client) {
    client = new Client({
      appId: config.FEISHU_APP_ID,
      appSecret: config.FEISHU_APP_SECRET,
    });
  }
  return client;
}

export async function sendTextMessage(chatId: string, text: string): Promise<void> {
  try {
    const c = getClient();
    await c.im.message.create({
      params: { receive_id_type: 'chat_id' },
      data: {
        receive_id: chatId,
        msg_type: 'text',
        content: JSON.stringify({ text }),
      },
    });
    logger.debug({ chatId, textLen: text.length }, 'Text message sent');
  } catch (err) {
    logger.error({ err, chatId }, 'Failed to send text message');
  }
}

export async function sendCardMessage(
  chatId: string,
  title: string,
  body: string,
  buttons: Array<{ text: string; value: string; type?: 'primary' | 'danger' | 'default' }>,
): Promise<string | null> {
  try {
    const c = getClient();

    const elements = [
      {
        tag: 'markdown',
        content: body,
      },
      {
        tag: 'hr',
      },
      {
        tag: 'action',
        actions: buttons.map((btn, idx) => ({
          tag: 'button',
          text: { tag: 'plain_text', content: btn.text },
          type: btn.type || 'primary',
          value: { btn_value: btn.value, index: idx },
        })),
      },
    ];

    const card = {
      header: {
        title: { tag: 'plain_text', content: title },
      },
      elements,
    };

    const res = await c.im.message.create({
      params: { receive_id_type: 'chat_id' },
      data: {
        receive_id: chatId,
        msg_type: 'interactive',
        content: JSON.stringify(card),
      },
    });

    const messageId = (res as { data?: { message_id?: string } })?.data?.message_id || null;
    logger.debug({ chatId, messageId, title }, 'Card message sent');
    return messageId;
  } catch (err) {
    logger.error({ err, chatId, title }, 'Failed to send card message');
    return null;
  }
}
