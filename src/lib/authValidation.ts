/** Validation and normalization helpers for Email (anti-fake/disposable + MX check) and Phone (E.164). */

export const DISPOSABLE_EMAIL_DOMAINS = new Set<string>([
  '10mail.org',
  '10minutemail.co.za',
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  '123-m.com',
  '1fsdfdsfsdf.tk',
  '20minutemail.com',
  '2prong.com',
  '30minutemail.com',
  '33mail.com',
  'a-bc.net',
  'anonbox.net',
  'anonymbox.com',
  'antispam.de',
  'binkmail.com',
  'bio-muesli.net',
  'bobmail.info',
  'bofthew.com',
  'brefmail.com',
  'bsnow.net',
  'bugmenot.com',
  'burnermail.io',
  'casualdx.com',
  'centermail.com',
  'chogmail.com',
  'choicemail1.com',
  'cool.fr.nf',
  'courriel.fr.nf',
  'courrieltemporaire.com',
  'crazymailing.com',
  'cubiclink.com',
  'curryworld.de',
  'cust.in',
  'dacoolest.com',
  'dandikmail.com',
  'dayrep.com',
  'dcemail.com',
  'deadaddress.com',
  'despam.it',
  'despammed.com',
  'devnullmail.com',
  'discard.email',
  'discardmail.com',
  'discardmail.de',
  'disposable.com',
  'disposableaddress.com',
  'disposableemailaddresses.com',
  'disposableinbox.com',
  'dispose.it',
  'disposeamail.com',
  'disposemail.com',
  'dispostable.com',
  'dm.w3internet.co.uk',
  'dodgeit.com',
  'dodgit.com',
  'dontreg.com',
  'dontsendmespam.de',
  'drdrb.net',
  'dropmail.me',
  'dudmail.com',
  'dump-email.info',
  'dumpandjunk.com',
  'dumpmail.de',
  'dumpyemail.com',
  'e4ward.com',
  'easytrashmail.com',
  'email60.com',
  'emaildienst.de',
  'emailfake.com',
  'emailgo.de',
  'emailias.com',
  'emailinfive.com',
  'emailmiser.com',
  'emailondeck.com',
  'emailsensei.com',
  'emailtemporanea.net',
  'emailtemporario.com.br',
  'emailthe.net',
  'emailtmp.com',
  'emailwarden.com',
  'emailx.at.hm',
  'emailxfer.com',
  'emz.net',
  'enterto.com',
  'ephemail.net',
  'etranquil.com',
  'example.com',
  'example.net',
  'example.org',
  'explodemail.com',
  'fake.com',
  'fakebox.org',
  'fakeinbox.com',
  'fakeinformation.com',
  'fakemail.fr',
  'fakemailgenerator.com',
  'fastacura.com',
  'filzmail.com',
  'fixmail.tk',
  'fleckens.hu',
  'fr33mail.info',
  'frapmail.com',
  'fux0ringduh.com',
  'garliclife.com',
  'generator.email',
  'get-mail.cf',
  'get-mail.ga',
  'get-mail.ml',
  'get-mail.tk',
  'getairmail.com',
  'getmails.eu',
  'getnada.com',
  'getonemail.com',
  'ghosttexter.de',
  'girlsundertheinfluence.com',
  'gishpuppy.com',
  'gmial.com',
  'great-host.in',
  'greensloth.com',
  'grr.la',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'hatespam.org',
  'hidemail.de',
  'hochsitze.com',
  'hotpop.com',
  'hulapla.de',
  'ieatspam.eu',
  'ieatspam.info',
  'ihateyoualot.info',
  'imails.info',
  'inbox.si',
  'inboxalias.com',
  'inboxclean.com',
  'inboxclean.org',
  'inboxkitten.com',
  'incognitomail.com',
  'incognitomail.net',
  'incognitomail.org',
  'insorg-mail.info',
  'instant-mail.de',
  'invalid.com',
  'ipoo.org',
  'irish2me.com',
  'jetable.com',
  'jetable.fr.nf',
  'jetable.net',
  'jetable.org',
  'jnxjn.com',
  'junk1e.com',
  'kasmail.com',
  'kaspop.com',
  'keepmymail.com',
  'killmail.com',
  'killmail.net',
  'klzlk.com',
  'kulturbetrieb.info',
  'kurzepost.de',
  'letthemeatspam.com',
  'lhsdv.com',
  'lifebyfood.com',
  'link2mail.net',
  'litedrop.com',
  'localhost',
  'lol.ovpn.to',
  'lookugly.com',
  'lopl.co.cc',
  'lortemail.dk',
  'lr78.com',
  'maboard.com',
  'mail-temporaire.fr',
  'mail.by',
  'mail.mezimages.net',
  'mail2rss.org',
  'mailbidon.com',
  'mailblocks.com',
  'mailcatch.com',
  'maildrop.cc',
  'maileater.com',
  'mailexpire.com',
  'mailforspam.com',
  'mailfreeonline.com',
  'mailin8r.com',
  'mailinater.com',
  'mailinator.com',
  'mailinator.net',
  'mailinator2.com',
  'mailincubator.com',
  'mailme.ir',
  'mailme.lv',
  'mailmetrash.com',
  'mailmoat.com',
  'mailnesia.com',
  'mailnull.com',
  'mailscrap.com',
  'mailshell.com',
  'mailsiphon.com',
  'mailtemp.info',
  'mailtothis.com',
  'mailzilla.com',
  'makemetheking.com',
  'meltmail.com',
  'messagebeamer.de',
  'mierdamail.com',
  'mintemail.com',
  'moburl.com',
  'mohmal.com',
  'moncourrier.fr.nf',
  'monemail.fr.nf',
  'monmail.fr.nf',
  'mt2009.com',
  'mx0.wwwnew.eu',
  'mycleaninbox.net',
  'mypartyclip.de',
  'myphantomemail.com',
  'myspaceinc.com',
  'mytemp.email',
  'mytrashmail.com',
  'neomailbox.com',
  'nepwk.com',
  'nervmich.net',
  'nervtmich.net',
  'netmails.com',
  'netmails.net',
  'netzidiot.de',
  'neverbox.com',
  'no-spam.ws',
  'nobulk.com',
  'noclickemail.com',
  'nogmailspam.info',
  'nomail.xl.cx',
  'nomail2me.com',
  'nomorespamemails.com',
  'nospam.ze.tc',
  'nospam4.us',
  'nospamfor.us',
  'nospamthanks.info',
  'notmailinator.com',
  'nowmymail.com',
  'nurfuerspam.de',
  'objectmail.com',
  'obobbo.com',
  'oneoffemail.com',
  'onewaymail.com',
  'online.ms',
  'oopi.org',
  'ordinaryamerican.net',
  'otherinbox.com',
  'ourklips.com',
  'outlawspam.com',
  'ovpn.to',
  'owlpic.com',
  'pancakemail.com',
  'pimpedupmyspace.com',
  'pjjkp.com',
  'plexolan.de',
  'poczta.onet.pl',
  'politikerclub.de',
  'poofy.org',
  'pookmail.com',
  'privacy.net',
  'proxymail.eu',
  'prtnx.com',
  'punkass.com',
  'putthisinyourspamdatabase.com',
  'quickinbox.com',
  'rcpt.at',
  'recode.me',
  'recursor.net',
  'regbypass.com',
  'rmqkr.net',
  'rppkn.com',
  'rtrtr.com',
  's0ny.net',
  'safe-mail.net',
  'safersignup.de',
  'safetymail.info',
  'safetypost.de',
  'sandelf.de',
  'saynotospams.com',
  'selfdestructingmail.com',
  'sendspamhere.com',
  'sharklasers.com',
  'shiftmail.com',
  'shitmail.me',
  'shortmail.net',
  'sibmail.com',
  'skeefmail.com',
  'slaskpost.se',
  'slopsbox.com',
  'smellfear.com',
  'snakemail.com',
  'sneakemail.com',
  'sofimail.com',
  'sofort-mail.de',
  'sogetthis.com',
  'soodonims.com',
  'spam.la',
  'spam.su',
  'spamavert.com',
  'spambob.net',
  'spambog.com',
  'spambog.de',
  'spambog.ru',
  'spambox.info',
  'spambox.irishspringrealty.com',
  'spambox.us',
  'spamcannon.com',
  'spamcannon.net',
  'spamcero.com',
  'spamcon.org',
  'spamcorptastic.com',
  'spamcowboy.com',
  'spamcowboy.net',
  'spamcowboy.org',
  'spamday.com',
  'spamex.com',
  'spamfree24.com',
  'spamfree24.de',
  'spamfree24.eu',
  'spamfree24.info',
  'spamfree24.net',
  'spamfree24.org',
  'spamgourmet.com',
  'spamherelots.com',
  'spamhereplease.com',
  'spamhole.com',
  'spamify.com',
  'spaminator.de',
  'spamkill.info',
  'spaml.com',
  'spaml.de',
  'spammotel.com',
  'spamobox.com',
  'spamoff.de',
  'spamslicer.com',
  'spamspot.com',
  'spamthis.co.uk',
  'spamthisplease.com',
  'spamtrail.com',
  'speed.1s.fr',
  'supergreatmail.com',
  'supermailer.jp',
  'suremail.info',
  'teewars.org',
  'teleworm.com',
  'teleworm.us',
  'temp-mail.com',
  'temp-mail.org',
  'temp-mail.ru',
  'tempail.com',
  'tempalias.com',
  'tempe-mail.com',
  'tempemail.biz',
  'tempemail.com',
  'tempinbox.co.uk',
  'tempinbox.com',
  'tempmail.com',
  'tempmail.de',
  'tempmail.eu',
  'tempmail.it',
  'tempmail2.com',
  'tempmailer.com',
  'tempomail.fr',
  'temporarioemail.com.br',
  'temporaryemail.net',
  'temporaryforwarding.com',
  'temporaryinbox.com',
  'test.com',
  'thanksnospam.info',
  'thankyou2010.com',
  'thisisnotmyrealemail.com',
  'throwawayemailaddress.com',
  'throwawaymail.com',
  'tilien.com',
  'tmailinator.com',
  'tradermail.info',
  'trash-amil.com',
  'trash-mail.at',
  'trash-mail.com',
  'trash-mail.de',
  'trash2009.com',
  'trashemail.de',
  'trashmail.at',
  'trashmail.com',
  'trashmail.de',
  'trashmail.me',
  'trashmail.net',
  'trashmail.org',
  'trashymail.com',
  'tyldd.com',
  'uggsrock.com',
  'wegwerfadresse.de',
  'wegwerfemail.de',
  'wegwerfmail.de',
  'wegwerfmail.net',
  'wegwerfmail.org',
  'wh4f.org',
  'whyspam.me',
  'willselfdestruct.com',
  'winemaven.info',
  'wronghead.com',
  'wuzup.net',
  'wuzupmail.net',
  'www.e4ward.com',
  'www.mailinator.com',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'ypmail.webarnak.fr.eu.org',
  'yuurok.com',
  'zehnminutenmail.de',
  'zippymail.info',
  'zoaxe.com',
  'zoemail.org',
]);

export const COMMON_DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.om': 'gmail.com',
  'gamil.co.id': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'hotmial.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'iclud.com': 'icloud.com',
};

const KNOWN_VALID_DOMAINS = new Set<string>([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.id',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'live.com',
  'proton.me',
  'protonmail.com',
]);

const FAKE_LOCAL_PART_RE =
  /^(test|testing|fake|faker|dummy|admin|user|guest|asdf|asdfgh|qwerty|qwert|zxcv|zxcvb|sdasdsa|dsaas|akakka|apaya|sapaya|yuhu|ajak|abcd|abcde|aaa+|xxx+|123+|sample|example|none|null|temp|spam|coba)[0-9_.-]*$/i;

async function domainHasMailRecords(domain: string): Promise<boolean> {
  if (KNOWN_VALID_DOMAINS.has(domain)) return true;
  if (typeof fetch !== 'function') return true;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`,
      { signal: ctrl.signal }
    );
    if (!res.ok) return true;
    const data = (await res.json()) as {
      Status?: number;
      Answer?: Array<{ data?: string }>;
    };
    if (data.Status === 3) return false; // NXDOMAIN
    if (Array.isArray(data.Answer) && data.Answer.length > 0) return true;

    // Fallback check for A record (RFC 5321 implicit MX)
    const aRes = await fetch(
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=A`,
      { signal: ctrl.signal }
    );
    if (!aRes.ok) return true;
    const aData = (await aRes.json()) as {
      Status?: number;
      Answer?: Array<{ data?: string }>;
    };
    return aData.Status !== 3 && Array.isArray(aData.Answer) && aData.Answer.length > 0;
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}

export async function validateAndNormalizeEmail(
  rawEmail: string,
  checkMx = true
): Promise<{ valid: boolean; email: string; error?: string }> {
  const email = rawEmail.trim().toLowerCase();
  if (!email) {
    return { valid: false, email: '', error: 'Masukkan alamat email yang valid.' };
  }

  const strictEmailRe = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,12}$/;
  if (!strictEmailRe.test(email)) {
    return { valid: false, email, error: 'Format email tidak valid.' };
  }

  const [localPart, domain] = email.split('@');
  if (!localPart || !domain || localPart.length < 3) {
    return {
      valid: false,
      email,
      error: 'Nama email minimal 3 karakter dan bukan alamat acak/palsu.',
    };
  }

  if (
    /^\d+$/.test(localPart) ||
    /^(.)\1{2,}$/.test(localPart) ||
    FAKE_LOCAL_PART_RE.test(localPart)
  ) {
    return {
      valid: false,
      email,
      error: 'Email terlihat seperti alamat percobaan/palsu. Gunakan email asli Anda.',
    };
  }

  if (COMMON_DOMAIN_TYPOS[domain]) {
    return {
      valid: false,
      email,
      error: `Domain email salah ketik. Maksud Anda @${COMMON_DOMAIN_TYPOS[domain]}?`,
    };
  }

  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return {
      valid: false,
      email,
      error: 'Email sementara / fake tidak diizinkan. Gunakan email asli Anda.',
    };
  }

  if (checkMx) {
    const reachable = await domainHasMailRecords(domain);
    if (!reachable) {
      return {
        valid: false,
        email,
        error: 'Domain email tidak ditemukan atau tidak aktif. Gunakan email asli yang valid.',
      };
    }
  }

  return { valid: true, email };
}

export function validateAndNormalizePhone(rawPhone: string): {
  valid: boolean;
  e164: string;
  syntheticEmail: string;
  error?: string;
} {
  const stripped = rawPhone.replace(/[\s\-().]/g, '');
  if (!stripped) {
    return {
      valid: false,
      e164: '',
      syntheticEmail: '',
      error: 'Masukkan nomor telepon yang valid.',
    };
  }

  let e164 = stripped;
  if (stripped.startsWith('08')) {
    e164 = `+62${stripped.slice(1)}`;
  } else if (stripped.startsWith('628')) {
    e164 = `+${stripped}`;
  } else if (!stripped.startsWith('+')) {
    return {
      valid: false,
      e164: '',
      syntheticEmail: '',
      error: 'Gunakan format 08... atau kode negara dengan awalan + (contoh: +6281234567890).',
    };
  }

  if (!/^\+[1-9][0-9]{8,14}$/.test(e164)) {
    return {
      valid: false,
      e164: '',
      syntheticEmail: '',
      error: 'Nomor telepon tidak valid. Pastikan jumlah digit benar (min. 10 digit).',
    };
  }

  if (e164.startsWith('+62') && !/^\+628[1-9][0-9]{7,11}$/.test(e164)) {
    return {
      valid: false,
      e164: '',
      syntheticEmail: '',
      error: 'Nomor HP Indonesia harus diawali 081–089 dan berjumlah 10–13 digit.',
    };
  }

  const digits = e164.slice(1);
  if (
    /(\d)\1{6,}/.test(digits) ||
    digits.includes('12345678') ||
    digits.includes('87654321')
  ) {
    return {
      valid: false,
      e164: '',
      syntheticEmail: '',
      error: 'Nomor telepon terlihat seperti nomor palsu. Masukkan nomor aktif Anda.',
    };
  }

  return {
    valid: true,
    e164,
    syntheticEmail: `hp.${digits}@phone.nihongotracker.my.id`,
  };
}


const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789',
  '1234567890', 'qwerty123', 'qwertyui', 'iloveyou', 'admin123',
  'letmein1', 'welcome1', 'abc12345', 'monkey123', 'dragon123',
  'football', 'baseball', 'sunshine', 'princess', 'superman',
  'indonesia', 'jakarta123', 'bismillah', 'rahasia123', 'sayang123',
]);

/**
 * Aturan password minimal (dipakai saat daftar & reset password).
 * Mengembalikan pesan error, atau null kalau lolos.
 */
export function validatePasswordStrength(raw: string): string | null {
  const pw = (raw || '').trim();
  if (pw.length < 8) return 'Password minimal 8 karakter.';
  if (pw.length > 72) return 'Password maksimal 72 karakter.';
  if (!/[A-Za-z]/.test(pw)) return 'Password harus mengandung huruf.';
  if (!/[0-9]/.test(pw)) return 'Password harus mengandung angka.';
  if (COMMON_PASSWORDS.has(pw.toLowerCase())) {
    return 'Password terlalu umum. Pakai kombinasi yang lain.';
  }
  return null;
}
