'use client';

import React from 'react';

export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="veld-view-enter w-full flex-1 flex flex-col">{children}</div>;
}
