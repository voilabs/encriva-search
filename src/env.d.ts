// Web modules that the server tests import use Vite's import.meta.glob (lazy form); tests replace them with mocks.
interface ImportMeta {
    glob<T = unknown>(
        pattern: string | string[],
        options?: { import?: string },
    ): Record<string, () => Promise<T>>;
}
