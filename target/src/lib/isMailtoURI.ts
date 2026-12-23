import trim from './trim';
import isEmail from './isEmail';
import type { IsEmailOptions } from './isEmail';
import assertString from './util/assertString';

type MailtoQuery = { cc: string; bcc: string };

function parseMailtoQueryString(queryString: string): MailtoQuery | false {
  const allowedParams = new Set(['subject', 'body', 'cc', 'bcc']),
    query: MailtoQuery = { cc: '', bcc: '' };
  let isParseFailed = false;

  const queryParams = queryString.split('&');

  if (queryParams.length > 4) {
    return false;
  }

  for (const q of queryParams) {
    const [key, value] = q.split('=');

    // checked for invalid and duplicated query params
    if (key && !allowedParams.has(key)) {
      isParseFailed = true;
      break;
    }

    if (value && (key === 'cc' || key === 'bcc')) {
      query[key] = value;
    }

    if (key) {
      allowedParams.delete(key);
    }
  }

  return isParseFailed ? false : query;
}

export default function isMailtoURI(url: string, options?: IsEmailOptions): boolean {
  assertString(url);

  if (url.indexOf('mailto:') !== 0) {
    return false;
  }

  const [to, queryString = ''] = url.replace('mailto:', '').split('?');

  if (!to && !queryString) {
    return true;
  }

  const query = parseMailtoQueryString(queryString);

  if (!query) {
    return false;
  }

  return `${to},${query.cc},${query.bcc}`
    .split(',')
    .every((email) => {
      const trimmed = trim(email, ' ');

      if (trimmed) {
        return isEmail(trimmed, options);
      }

      return true;
    });
}
