import { createContext, useContext, useState, type ReactNode } from 'react';
import { api } from './api';

type Session = { token: string | null; email: string | null; login: (email: string, password: string, name?: string) => Promise<void>; logout: () => void };
const Context = createContext<Session | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  async function login(address: string, password: string, name?: string) {
    const result = await api<{ accessToken: string; user: { email: string; role: string } }>(name ? '/auth/register' : '/auth/login', 'POST', name ? { email: address, password, displayName: name } : { email: address, password });
    if (result.user.role !== 'CUSTOMER') throw new Error('Ứng dụng này dành cho khách mua vé.');
    setToken(result.accessToken); setEmail(result.user.email);
  }
  return <Context.Provider value={{ token, email, login, logout: () => { setToken(null); setEmail(null) } }}>{children}</Context.Provider>;
}
export function useSession() { const session = useContext(Context); if (!session) throw new Error('SessionProvider missing'); return session; }
