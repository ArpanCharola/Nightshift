import assertString from './util/assertString';
import isIP from './isIP';

const subnetMaybe = /^\d{1,3}$/;
const v4Subnet = 32;
const v6Subnet = 128;

export default function isIPRange(str: string, version: string | number = ''): boolean {
  assertString(str);
  const parts = str.split('/');

  // parts[0] -> ip, parts[1] -> subnet
  if (parts.length !== 2) {
    return false;
  }

  const subnet = parts[1];

  if (!subnetMaybe.test(subnet)) {
    return false;
  }

  // Disallow preceding 0 i.e. 01, 02, ...
  if (subnet.length > 1 && subnet.startsWith('0')) {
    return false;
  }

  const isValidIP = isIP(parts[0], version);
  if (!isValidIP) {
    return false;
  }

  // Define valid subnet according to IP's version
  let expectedSubnet: number;
  switch (String(version)) {
    case '4':
      expectedSubnet = v4Subnet;
      break;

    case '6':
      expectedSubnet = v6Subnet;
      break;

    default:
      expectedSubnet = isIP(parts[0], '6') ? v6Subnet : v4Subnet;
  }

  const subnetNumber = Number(subnet);
  return subnetNumber <= expectedSubnet && subnetNumber >= 0;
}
