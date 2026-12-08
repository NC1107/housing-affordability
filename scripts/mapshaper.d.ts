declare module 'mapshaper' {
  const mapshaper: { applyCommands(commands: string): Promise<Record<string, Buffer | string>> }
  export default mapshaper
}
