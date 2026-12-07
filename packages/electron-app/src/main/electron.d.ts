declare module 'electron' {
    export interface BrowserWindowConstructorOptions {
        width?: number;
        height?: number;
        minWidth?: number;
        minHeight?: number;
        title?: string;
        backgroundColor?: string;
        webPreferences?: {
            preload?: string;
            contextIsolation?: boolean;
            sandbox?: boolean;
            nodeIntegration?: boolean;
        };
        show?: boolean;
    }

    export class BrowserWindow {
        constructor(options?: BrowserWindowConstructorOptions);
        once(event: string, listener: () => void): void;
        on(event: string, listener: () => void): void;
        show(): void;
        loadURL(url: string): Promise<void>;
        loadFile(filePath: string): Promise<void>;
        static getAllWindows(): BrowserWindow[];
    }

    export const app: {
        isPackaged: boolean;
        whenReady(): Promise<void>;
        on(event: string, listener: () => void): void;
        quit(): void;
    };

    export const ipcMain: {
        handle(
            channel: string,
            listener: (event: unknown, ...args: any[]) => Promise<unknown> | unknown
        ): void;
    };

    export const dialog: {
        showSaveDialog(
            window: BrowserWindow,
            options: {
                defaultPath?: string;
                filters?: Array<{ name: string; extensions: string[] }>;
            }
        ): Promise<{ canceled: boolean; filePath?: string }>;
    };

    export const contextBridge: {
        exposeInMainWorld(apiKey: string, api: unknown): void;
    };

    export const ipcRenderer: {
        invoke(channel: string, ...args: unknown[]): Promise<unknown>;
    };
}
