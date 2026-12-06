'use client';

import { createContext, useCallback, useContext, useState } from 'react';
import { disableDeviceAlerts, pushConfigured } from './live/notifications';

const SchoolSession = createContext(null);

export function SessionProvider({ children }) {
  const [session, setCurrentSession] = useState(null);
  const setSession = useCallback(next => {
    if (!next && session?.access_token && pushConfigured) disableDeviceAlerts(session.access_token).catch(() => {});
    setCurrentSession(next);
  }, [session]);
  return <SchoolSession.Provider value={{ session, setSession }}>{children}</SchoolSession.Provider>;
}

export function useSchoolSession() {
  return useContext(SchoolSession);
}
