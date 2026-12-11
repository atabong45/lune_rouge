// Prépare les identifiants de l'administration. Usage : npm run admin:hash -- <identifiant> <mot de passe>
// Affiche les trois variables d'environnement à définir, et le lien otpauth:// à ouvrir dans une application TOTP.
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { base32Encode } from '../server/auth';

const [user, password] = process.argv.slice(2);
if (!user || !password || password.length < 10) { console.error('Usage : npm run admin:hash -- <identifiant> <mot de passe d\'au moins 10 caractères>'); process.exit(1); }
const secret = base32Encode(randomBytes(20));
console.log('ADMIN_USER=' + user);
console.log("ADMIN_PASSWORD_HASH='" + bcrypt.hashSync(password, 12) + "'");
console.log('ADMIN_TOTP_SECRET=' + secret);
console.log('\nÀ enregistrer dans une application TOTP (Google Authenticator, Aegis, 2FAS...) :');
console.log('otpauth://totp/LuneRouge:' + encodeURIComponent(user) + '?secret=' + secret + '&issuer=LuneRouge&digits=6&period=30');
