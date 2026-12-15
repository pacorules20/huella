import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { CustomTemplate } from '@shared/types'
import { customOptions, customRef } from '@shared/customTemplate'
import { readJson, writeJson } from './fsutil'
import { vaultRoot } from './vault'

/** Biblioteca de plantillas propias del vault: un solo JSON en `.huella/`. */

interface TemplatesFile {
  version: 1
  templates: CustomTemplate[]
}

const file = () => join(vaultRoot(), '.huella', 'templates.json')

/** Normaliza una entrada: lo que se lee o se recibe nunca entra sin acotar. */
function clean(t: Partial<CustomTemplate>, id: string): CustomTemplate {
  const o = customOptions(t.ref)
  o.tpl = id
  if (typeof t.name === 'string' && t.name.trim()) o.name = t.name.trim().slice(0, 60)
  return { id, name: o.name, ref: customRef(o) }
}

async function read(): Promise<CustomTemplate[]> {
  const data = await readJson<TemplatesFile>(file())
  if (!data || !Array.isArray(data.templates)) return []
  return data.templates
    .filter((t) => t && typeof t.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(t.id))
    .map((t) => clean(t, t.id))
}

const write = (templates: CustomTemplate[]) => writeJson(file(), { version: 1, templates } satisfies TemplatesFile)

export const listTemplates = read

export async function saveTemplate(t: CustomTemplate): Promise<CustomTemplate> {
  const id = typeof t?.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(t.id) ? t.id : randomUUID()
  const entry = clean(t ?? {}, id)
  const all = await read()
  const i = all.findIndex((x) => x.id === id)
  if (i >= 0) all[i] = entry
  else all.push(entry)
  await write(all)
  return entry
}

export async function removeTemplate(id: string): Promise<void> {
  const all = await read()
  await write(all.filter((t) => t.id !== id))
}
