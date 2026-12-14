import { app } from 'electron'
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson } from './fsutil'

interface Settings {
  recentVaults: string[]
}

const file = () => join(app.getPath('userData'), 'settings.json')

async function load(): Promise<Settings> {
  return (await readJson<Settings>(file())) ?? { recentVaults: [] }
}

export async function recentVaults(): Promise<string[]> {
  const { recentVaults } = await load()
  const alive = await Promise.all(
    recentVaults.map((p) =>
      access(p).then(
        () => p,
        () => null
      )
    )
  )
  return alive.filter((p): p is string => p !== null)
}

export async function rememberVault(root: string): Promise<void> {
  const s = await load()
  s.recentVaults = [root, ...s.recentVaults.filter((p) => p !== root)].slice(0, 10)
  await writeJson(file(), s)
}
