import { cookies } from 'next/headers';
import { verifySession } from '../../lib/session';
import NavbarClient, { SessionUser } from './NavbarClient';

export default async function Navbar() {
  const cookieStore = await cookies();
  const raw = cookieStore.get('user_session')?.value;
  const user = verifySession<SessionUser>(raw);

  return <NavbarClient user={user} />;
}