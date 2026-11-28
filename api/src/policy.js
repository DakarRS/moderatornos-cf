export const COMMON =
  'password,passw0rd,p@ssw0rd,p@ssword,password1,password12,password123,password1234,password12345,pass1234,letmein,welcome,welcome1,welcome123,admin,administrator,admin123,admin1234,adminadmin,root,toor,qwerty,qwertyuiop,qwerty123,qwerty1234,qwertyuiop123,asdfgh,asdfghjkl,zxcvbnm,1qaz2wsx,1q2w3e4r,1q2w3e4r5t,qazwsx,iloveyou,monkey,dragon,master,shadow,sunshine,princess,football,baseball,superman,batman,trustno1,changeme,default,minecraft,moderator,moderatornos,moderatornos1,discord,hunter2,abc123,abcd1234,abcdefgh,abcdefghijkl,123456,1234567,12345678,123456789,1234567890,12345678901,123456789012,111111111111,000000000000,123123123,123412341234,aaaaaaaaaaaa,qwertyuiopas'.split(
    ',',
  );
export const pwRules = (pw, user, common) => {
  const p = String(pw ?? '');
  const low = p.toLowerCase();
  const u = String(user ?? '')
    .trim()
    .toLowerCase();
  const stripped = low.replace(/[^a-z0-9]/g, '');
  const leet = low
    .replace(/0/g, 'o')
    .replace(/[1!]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/7/g, 't')
    .replace(/[^a-z]/g, '');
  const bad = common.some(
    (w) =>
      low === w ||
      stripped === w ||
      (w.length >= 8 && (low.startsWith(w) || stripped.startsWith(w)) && p.length <= w.length + 3) ||
      (w.length >= 6 && leet === w),
  );
  const rep = /^(.{1,3})\1+$/.test(p);
  return [
    { id: 'len', label: 'At least 12 characters', ok: p.length >= 12 },
    { id: 'max', label: 'No more than 128 characters', ok: p.length <= 128 },
    { id: 'upper', label: 'An uppercase letter', ok: /[A-Z]/.test(p) },
    { id: 'lower', label: 'A lowercase letter', ok: /[a-z]/.test(p) },
    { id: 'digit', label: 'A number', ok: /[0-9]/.test(p) },
    { id: 'sym', label: 'A symbol, like ! ? # % or a space', ok: /[^A-Za-z0-9]/.test(p) },
    { id: 'user', label: 'Does not contain your username', ok: !(u.length >= 3 && low.includes(u)) },
    { id: 'common', label: 'Not a common or repeating password', ok: p.length > 0 && !bad && !rep },
  ];
};
export const pwProblem = (pw, user) => {
  if (typeof pw !== 'string') return 'The password is missing.';
  const f = pwRules(pw, user, COMMON).filter((r) => !r.ok);
  return f.length
    ? 'The password does not meet the rules: ' + f.map((r) => r.label.toLowerCase()).join('; ') + '.'
    : null;
};
