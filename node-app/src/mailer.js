import net from 'node:net';
import tls from 'node:tls';

function readResponse(socket) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const onData = chunk => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1] || '';
      if (/^\d{3} /.test(last)) {
        cleanup();
        resolve({ code: Number(last.slice(0, 3)), text: buffer.trim() });
      }
    };
    const onError = err => { cleanup(); reject(err); };
    const onClose = () => { cleanup(); reject(new Error('SMTP connection closed unexpectedly.')); };
    const cleanup = () => {
      socket.off('data', onData);
      socket.off('error', onError);
      socket.off('close', onClose);
    };
    socket.on('data', onData);
    socket.on('error', onError);
    socket.on('close', onClose);
  });
}

async function command(socket, line, expectedCodes) {
  const wait = readResponse(socket);
  socket.write(line + '\r\n');
  const res = await wait;
  if (expectedCodes && !expectedCodes.includes(res.code)) {
    throw new Error(`SMTP error ${res.code}`);
  }
  return res;
}

function encodeHeader(value) {
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function sanitizeAddress(value) {
  return String(value || '').replace(/[\r\n<>]/g, '').trim();
}

export async function sendMail(smtp, { to, subject, text }) {
  if (!smtp || !smtp.host || !smtp.user || !smtp.pass) {
    throw new Error('SMTP is not configured.');
  }
  const recipient = sanitizeAddress(to);
  if (!/^\S+@\S+\.\S+$/.test(recipient)) {
    throw new Error('Invalid recipient email address.');
  }
  const port = Number(smtp.port || 465);
  const useTlsDirect = smtp.secure !== false && port === 465;
  const fromHeader = smtp.from || `Gramaswaraj <${smtp.user}>`;
  const envelopeFrom = sanitizeAddress((fromHeader.match(/<([^>]+)>/) || [])[1] || smtp.user);

  let socket;
  try {
    socket = await new Promise((resolve, reject) => {
      const s = useTlsDirect
        ? tls.connect({ host: smtp.host, port, servername: smtp.host, rejectUnauthorized: true }, () => resolve(s))
        : net.connect({ host: smtp.host, port }, () => resolve(s));
      s.setTimeout(15000, () => {
        s.destroy(new Error('SMTP connection timed out.'));
      });
      s.once('error', reject);
    });

    const greeting = await readResponse(socket);
    if (greeting.code !== 220) throw new Error(`SMTP greeting error ${greeting.code}`);

    await command(socket, 'EHLO gramaswaraj.in', [250]);

    if (!useTlsDirect) {
      await command(socket, 'STARTTLS', [220]);
      socket = await new Promise((resolve, reject) => {
        const secure = tls.connect({ socket, servername: smtp.host, rejectUnauthorized: true }, () => resolve(secure));
        secure.setTimeout(15000, () => secure.destroy(new Error('SMTP TLS timed out.')));
        secure.once('error', reject);
      });
      await command(socket, 'EHLO gramaswaraj.in', [250]);
    }

    await command(socket, 'AUTH LOGIN', [334]);
    await command(socket, Buffer.from(smtp.user, 'utf8').toString('base64'), [334]);
    await command(socket, Buffer.from(smtp.pass, 'utf8').toString('base64'), [235]);

    await command(socket, `MAIL FROM:<${envelopeFrom}>`, [250]);
    await command(socket, `RCPT TO:<${recipient}>`, [250, 251]);
    await command(socket, 'DATA', [354]);

    const body = [
      `From: ${encodeHeader(fromHeader)}`,
      `To: <${recipient}>`,
      `Subject: ${encodeHeader(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(text, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').trim(),
      '.',
    ].join('\r\n');

    await command(socket, body, [250]);
    try { await command(socket, 'QUIT', [221]); } catch {}
    return true;
  } finally {
    if (socket && !socket.destroyed) socket.end();
  }
}

export function facilitatorLoginEmail({ name, number, username, password, origin, isReset }) {
  const loginUrl = `${origin}/accounts/login/`;
  const subject = isReset
    ? `Gramaswaraj: Your temporary password has been reset (${number})`
    : `Gramaswaraj: Your Facilitator Portal login details (${number})`;
  const text = [
    `Hello ${name},`,
    '',
    isReset
      ? 'Your Gramaswaraj Media Facilitator Portal temporary password has been reset.'
      : 'Your Gramaswaraj Media Facilitator Portal login has been created.',
    '',
    `Facilitator ID: ${number}`,
    `Sign-in URL: ${loginUrl}`,
    `Username: ${username}`,
    `Temporary password: ${password}`,
    '',
    'For your security, you will be asked to change this temporary password when you sign in for the first time.',
    '',
    '---',
    `നമസ്കാരം ${name},`,
    '',
    isReset
      ? 'നിങ്ങളുടെ ഗ്രാമസ്വരാജ് മീഡിയ ഫെസിലിറ്റേറ്റർ പോർട്ടൽ താൽക്കാലിക പാസ്‌വേഡ് പുനഃസജ്ജമാക്കിയിരിക്കുന്നു.'
      : 'നിങ്ങളുടെ ഗ്രാമസ്വരാജ് മീഡിയ ഫെസിലിറ്റേറ്റർ പോർട്ടൽ ലോഗിൻ തയ്യാറായിരിക്കുന്നു.',
    '',
    `ഫെസിലിറ്റേറ്റർ ഐഡി: ${number}`,
    `ലോഗിൻ ലിങ്ക്: ${loginUrl}`,
    `യൂസർനെയിം: ${username}`,
    `താൽക്കാലിക പാസ്‌വേഡ്: ${password}`,
    '',
    'ആദ്യമായി ലോഗിൻ ചെയ്യുമ്പോൾ സുരക്ഷയ്ക്കായി ഈ താൽക്കാലിക പാസ്‌വേഡ് നിർബന്ധമായും മാറ്റണം.',
    '',
    'Gramaswaraj · Kerala Grama Panchayath Association',
  ].join('\n');
  return { subject, text };
}
