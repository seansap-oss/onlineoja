'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { publicFields } from './site-content';
import { supabaseRequest, supabaseUrl } from './supabase-request';

export const baseContent = Object.fromEntries(Object.entries(publicFields).map(([key, value]) => [key, value.initial]));
export const contentProject = supabaseUrl?.replace(/\/$/, '') === 'https://bfttlkapphmachpdrodg.supabase.co';
const SiteContent = createContext(baseContent);

export default function ContentProvider({ children }) {
  const [content, setContent] = useState(baseContent);
  useEffect(() => {
    if (!contentProject) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const [site] = await supabaseRequest('/rest/v1/site_public_content?id=eq.1&select=content', { signal: controller.signal });
        if (!controller.signal.aborted && site?.content) setContent({ ...baseContent, ...site.content });
      } catch { /* The bundled content also works when the database is unavailable. */ }
    }
    refresh();
    window.addEventListener('onlineoja-content-updated', refresh);
    return () => { controller.abort(); window.removeEventListener('onlineoja-content-updated', refresh); };
  }, []);
  return <SiteContent.Provider value={content}>{children}</SiteContent.Provider>;
}

export const useSiteContent = () => useContext(SiteContent);
