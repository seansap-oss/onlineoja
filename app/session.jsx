'use client';

import { createContext, useContext, useState } from 'react';

const SchoolSession = createContext(null);

export function SessionProvider({ children }) {
  const [session, setSession] = useState(null);
  return <SchoolSession.Provider value={{ session, setSession }}>{children}</SchoolSession.Provider>;
}

export function useSchoolSession() {
  return useContext(SchoolSession);
}
