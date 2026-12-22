const includes = <T>(arr: readonly T[], val: T): boolean => arr.some(arrVal => val === arrVal);

export default includes;
