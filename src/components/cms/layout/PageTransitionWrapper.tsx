'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { usePathname } from 'next/navigation';

interface WrapperProps {
  children: React.ReactNode;
}

/**
 * Fades each page in. It sits inside the shared layout, so only the page area animates; the sidebar and
 * top bar stay still. (No exit animation: in the App Router the old page is already gone by then.)
 */
export function PageTransitionWrapper({ children }: WrapperProps) {
  const pathname = usePathname();

  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] as const }}
      className="flex w-full flex-1 flex-col"
    >
      {children}
    </motion.div>
  );
}

export default PageTransitionWrapper;
