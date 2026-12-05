const DISPOSABLE_MAIL_DOMAINS = new Set<string>([
  "tempmail.com",
  "tempmail.org",
  "tempmail.net",
  "tempmail.de",
  "tempmail.plus",
  "tempmailo.com",
  "tempmailaddress.com",
  "tempmaildemo.com",
  "tempmail2.com",
  "temp-mail.org",
  "temp-mail.io",
  "temp-mail.ru",
  "temp-mail.de",
  "temp-mail.com",
  "tempail.com",
  "tmpmail.org",
  "tmpmail.net",
  "tempemail.com",
  "tempemail.net",
  "tempemail.biz",
  "tempinbox.com",
  "tempinbox.co.uk",
  "tempe-mail.com",
  "tempr.email",
  "tempymail.com",
  "tempalias.com",
  "10minutemail.com",
  "10minutemail.net",
  "10minutemail.org",
  "10minutemail.co.uk",
  "10minutemail.de",
  "10minemail.com",
  "20minutemail.com",
  "minuteinbox.com",
  "zehnminuten.de",
  "zehnminutenmail.de",
  "guerrillamail.com",
  "guerrillamail.org",
  "guerrillamail.net",
  "guerrillamail.biz",
  "guerrillamail.de",
  "guerrillamail.info",
  "guerrillamailblock.com",
  "sharklasers.com",
  "grr.la",
  "pokemail.net",
  "spam4.me",
  "mailinator.com",
  "mailinator2.com",
  "mailinator.net",
  "notmailinator.com",
  "mailinater.com",
  "mailin8r.com",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
  "cool.fr.nf",
  "jetable.fr.nf",
  "jetable.com",
  "jetable.net",
  "jetable.org",
  "courriel.fr.nf",
  "moncourrier.fr.nf",
  "monemail.fr.nf",
  "monmail.fr.nf",
  "throwawaymail.com",
  "throwam.com",
  "trashmail.com",
  "trashmail.net",
  "trashmail.org",
  "trashmail.me",
  "trashmail.at",
  "trashmail.de",
  "trash-mail.com",
  "trashmailer.com",
  "trashymail.com",
  "trashemail.de",
  "trashdevil.com",
  "trash2009.com",
  "getnada.com",
  "nada.email",
  "mohmal.com",
  "maildrop.cc",
  "dispostable.com",
  "burnermail.io",
  "fakeinbox.com",
  "fakemail.net",
  "emailfake.com",
  "generator.email",
  "mintemail.com",
  "emailondeck.com",
  "moakt.com",
  "dropmail.me",
  "linshiyouxiang.net",
  "harakirimail.com",
  "mailnesia.com",
  "anonbox.net",
  "byom.de",
  "inboxkitten.com",
  "mailsac.com",
  "mailcatch.com",
  "mytemp.email",
  "crazymailing.com",
  "tmail.ws",
  "tmailor.com",
  "tmailinator.com",
  "incognitomail.com",
  "wegwerfmail.de",
  "soodonims.com",
  "spamgourmet.com",
  "meltmail.com",
  "mail-temporaire.fr",
  "quickinbox.com",
  "nowmymail.com",
  "discard.email",
  "discardmail.com",
  "spambog.com",
  "spambog.de",
  "spambog.ru",
  "spambox.us",
  "spambox.info",
  "binkmail.com",
  "bobmail.info",
  "chammy.info",
  "devnullmail.com",
  "dodgit.com",
  "e4ward.com",
  "eyepaste.com",
  "filzmail.com",
  "getairmail.com",
  "gishpuppy.com",
  "haltospam.com",
  "hulapla.de",
  "imails.info",
  "kasmail.com",
  "klzlk.com",
  "kurzepost.de",
  "lookugly.com",
  "lortemail.dk",
  "lr78.com",
  "mailbidon.com",
  "mailblocks.com",
  "mailexpire.com",
  "mailfreeonline.com",
  "mailismagic.com",
  "mailme.lv",
  "mailmetrash.com",
  "mailmoat.com",
  "mailnull.com",
  "mailscrap.com",
  "mailshell.com",
  "mailsiphon.com",
  "mailslite.com",
  "mailzilla.com",
  "mailtothis.com",
  "mbx.cc",
  "meinspamschutz.de",
  "mierdamail.com",
  "nobulk.com",
  "noclickemail.com",
  "nomail2me.com",
  "nospam4.us",
  "nospamfor.us",
  "nospamthanks.info",
  "objectmail.com",
  "oneoffemail.com",
  "onewaymail.com",
  "otherinbox.com",
  "outlawspam.com",
  "owlpic.com",
  "pancakemail.com",
  "pookmail.com",
  "proxymail.eu",
  "rcpt.at",
  "recode.me",
  "recursor.net",
  "regbypass.com",
  "rmqkr.net",
  "rppkn.com",
  "rtrtr.com",
  "safe-mail.net",
  "safersignup.de",
  "safetymail.info",
  "safetypost.de",
  "saynotospams.com",
  "selfdestructingmail.com",
  "sendspamhere.com",
  "shiftmail.com",
  "shitmail.me",
  "shortmail.net",
  "skeefmail.com",
  "slaskpost.se",
  "slopsbox.com",
  "smellfear.com",
  "snakemail.com",
  "sneakemail.com",
  "snkmail.com",
  "sofimail.com",
  "sofort-mail.de",
  "sogetthis.com",
  "spam.la",
  "spam.su",
  "spamavert.com",
  "spambob.net",
  "spambob.org",
  "spamcannon.com",
  "spamcero.com",
  "spamcon.org",
  "spamcorptastic.com",
  "spamcowboy.com",
  "spamday.com",
  "spamex.com",
  "spamfree24.com",
  "spamfree24.de",
  "spamfree24.eu",
  "spamfree24.info",
  "spamfree24.net",
  "spamfree24.org",
  "spamherelots.com",
  "spamhereplease.com",
  "spamhole.com",
  "spamify.com",
  "spaminator.de",
  "spamkill.info",
  "spaml.com",
  "spaml.de",
  "spammotel.com",
  "spamobox.com",
  "spamoff.de",
  "spamslicer.com",
  "spamspot.com",
  "spamthis.co.uk",
  "spamthisplease.com",
  "spamtrail.com",
  "supergreatmail.com",
  "suremail.info",
  "teleworm.com",
  "teleworm.us",
  "thanksnospam.info",
  "thisisnotmyrealemail.com",
  "tradermail.info",
  "twinmail.de",
  "venompen.com",
  "veryrealemail.com",
  "wh4f.org",
  "whyspam.me",
  "willselfdestruct.com",
  "wronghead.com",
  "xagloo.com",
  "xemaps.com",
  "xents.com",
  "xmaily.com",
  "xoxy.net",
  "yogamaven.com",
  "zippymail.info",
  "zoemail.org",
  "armyspy.com",
  "cuvox.de",
  "dayrep.com",
  "einrot.com",
  "fleckens.hu",
  "gustr.com",
  "jourrapide.com",
  "rhyta.com",
  "superrito.com",
  "abyssmail.com",
  "amilegit.com",
  "33mail.com",
  "2prong.com",
  "4warding.com",
  "6paq.com",
  "9ox.net",
  "ezztt.com",
  "vmani.com",
  "bspamfree.org",
]);

const DISPOSABLE_PATTERN_RE =
  /(^|\.)(temp[-_]?mail|throwaway|trash[-_]?mail|fake[-_]?mail|burner[-_]?mail|10min(ute)?mail|minute[-_]?inbox|disposable|guerrilla|mailinator|yopmail|spam[-_]?(box|free|mail|gourmet))(\.|$)/i;

const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmailAddress(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Returns a canonical email key so Gmail dot-variants and +tag aliases
 * (e.g., `rahul.krishna+1@gmail.com` vs `rahulkrishna@googlemail.com`)
 * map to the same account key for duplicate prevention.
 */
export function canonicalEmailKey(raw: string): string {
  const normalized = normalizeEmailAddress(raw);
  const atIdx = normalized.lastIndexOf("@");
  if (atIdx <= 0) return normalized;
  let local = normalized.slice(0, atIdx);
  let domain = normalized.slice(atIdx + 1);

  if (domain === "googlemail.com") {
    domain = "gmail.com";
  }

  const plusIdx = local.indexOf("+");
  if (plusIdx > 0) {
    local = local.slice(0, plusIdx);
  }

  if (domain === "gmail.com") {
    local = local.replace(/\./g, "");
  }

  return `${local}@${domain}`;
}

export function isDisposableEmailDomain(rawEmail: string): {
  disposable: boolean;
  domain: string;
} {
  const normalized = normalizeEmailAddress(rawEmail);
  const atIdx = normalized.lastIndexOf("@");
  const domain = atIdx >= 0 ? normalized.slice(atIdx + 1) : "";
  if (!domain) return { disposable: false, domain: "" };

  const parts = domain.split(".");
  for (let i = 0; i <= parts.length - 2; i += 1) {
    const candidate = parts.slice(i).join(".");
    if (DISPOSABLE_MAIL_DOMAINS.has(candidate)) {
      return { disposable: true, domain };
    }
  }

  if (DISPOSABLE_PATTERN_RE.test(domain)) {
    return { disposable: true, domain };
  }

  return { disposable: false, domain };
}

export interface EmailValidationResult {
  valid: boolean;
  disposable: boolean;
  normalized: string;
  canonicalKey: string;
  domain: string;
  message?: string;
}

export function validateSignupEmail(rawEmail: string): EmailValidationResult {
  const normalized = normalizeEmailAddress(rawEmail);
  const atIdx = normalized.lastIndexOf("@");
  const domain = atIdx >= 0 ? normalized.slice(atIdx + 1) : "";
  const canonicalKey = canonicalEmailKey(normalized);

  if (!normalized || !BASIC_EMAIL_RE.test(normalized)) {
    return {
      valid: false,
      disposable: false,
      normalized,
      canonicalKey,
      domain,
      message: "Please enter a valid email address.",
    };
  }

  const { disposable } = isDisposableEmailDomain(normalized);
  if (disposable) {
    return {
      valid: false,
      disposable: true,
      normalized,
      canonicalKey,
      domain,
      message:
        "This email ID is not accepted because temporary or disposable mail tools are not allowed. Please use Google Mail (Gmail) or another valid permanent mail resource.",
    };
  }

  return {
    valid: true,
    disposable: false,
    normalized,
    canonicalKey,
    domain,
  };
}
