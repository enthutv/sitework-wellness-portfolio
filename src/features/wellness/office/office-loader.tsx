'use client';
import dynamic from 'next/dynamic';
export default dynamic(()=>import('./office-client'),{ssr:false,loading:()=> <p>Preparing fictional office…</p>});
