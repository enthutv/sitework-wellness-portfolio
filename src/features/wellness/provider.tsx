'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { OwnerDecision } from './coordinator';
import {accountKey,sessionKey,parseAccount,currentOwner} from './owner-access';
import type { KnowledgeCommand } from './knowledge';
import { WellnessRuntime, browserHost, type Snapshot } from './runtime';
import { PersistentWellnessRuntime, type StorageStatus } from './persistent-runtime';
interface Value {
    ownerDecision: (command: OwnerDecision) => Promise<void>;
    storageStatus: StorageStatus;
    publicView: boolean;
    rolloverEnabled: boolean;
    snapshot: Snapshot | null;
    wall: number;
    pause: () => void;
    resume: () => void;
    newRun: () => void;
    knowledgeCommand: (command: KnowledgeCommand) => void | Promise<void>;
}
const Context = createContext<Value | null>(null);
export function WellnessProvider({ children, publicView = false, rolloverEnabled = true }: {
    children: ReactNode;
    publicView?: boolean;
    rolloverEnabled?: boolean;
}) {
    const runtime = useRef<WellnessRuntime | PersistentWellnessRuntime | null>(null);
    const [value, setValue] = useState<{
        snapshot: Snapshot | null;
        wall: number;
        storageStatus: StorageStatus;
    }>({ snapshot: null, wall: 0, storageStatus: 'preparing' });
    useEffect(() => {
        const host = browserHost();
        const instance = publicView
            ? new PersistentWellnessRuntime(host, (snapshot, wall, storageStatus) => setValue({snapshot, wall, storageStatus}), undefined, undefined, rolloverEnabled, true)
            : new WellnessRuntime(host, (snapshot, wall) => setValue({snapshot, wall, storageStatus: 'ready'}));
        runtime.current = instance;
        instance.start();
        return () => { instance.stop(); runtime.current = null; };
    }, [publicView, rolloverEnabled]);
    return <Context.Provider value={{
        ...value, publicView, rolloverEnabled,
        pause: () => { if (runtime.current instanceof WellnessRuntime) runtime.current.pause(); },
        resume: () => { if (runtime.current instanceof WellnessRuntime) runtime.current.resume(); },
        newRun: () => { if (runtime.current instanceof WellnessRuntime) runtime.current.newRun(); },
        ownerDecision: async command => {
            const session = currentOwner(sessionStorage.getItem(sessionKey),parseAccount(localStorage.getItem(accountKey)),Date.now());
            if (!session || session.username !== command.reviewer || !(runtime.current instanceof PersistentWellnessRuntime))
                throw Error('Sign in in the active operations tab.');
            await runtime.current.ownerDecision(command);
        },
        knowledgeCommand: command => runtime.current?.knowledgeCommand(command),
    }}>{children}</Context.Provider>;
}
export function useWellness() { const value = useContext(Context); if (!value)
    throw Error('Wellness layout required'); return value; }
