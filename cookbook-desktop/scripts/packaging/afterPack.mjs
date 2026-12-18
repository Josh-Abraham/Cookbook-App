import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as ResEdit from 'resedit'

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ENGLISH_US = 1033
const UNICODE_CODEPAGE = 1200

/** Sets the book icon and the product details on the Windows exe, since electron-builder's own editing needs Wine on a Mac. */
export default async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return

  const packageJson = JSON.parse(await readFile(join(projectRoot, 'package.json'), 'utf8'))
  const [major = 0, minor = 0, patch = 0] = packageJson.version.split('.').map(Number)
  const productName = context.packager.appInfo.productName
  const exePath = join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`)

  const exe = ResEdit.NtExecutable.from(await readFile(exePath))
  const resources = ResEdit.NtExecutableResource.from(exe)

  const icon = ResEdit.Data.IconFile.from(await readFile(join(projectRoot, 'resources', 'icon.ico')))
  const iconGroupIds = ResEdit.Resource.IconGroupEntry.fromEntries(resources.entries).map((group) => group.id)
  for (const id of iconGroupIds) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      resources.entries,
      id,
      ENGLISH_US,
      icon.icons.map((item) => item.data),
    )
  }

  const [versionInfo] = ResEdit.Resource.VersionInfo.fromEntries(resources.entries)
  if (versionInfo === undefined) throw new Error(`afterPack: ${exePath} has no version resource to edit`)
  versionInfo.setFileVersion(major, minor, patch, 0, ENGLISH_US)
  versionInfo.setProductVersion(major, minor, patch, 0, ENGLISH_US)
  versionInfo.setStringValues(
    { lang: ENGLISH_US, codepage: UNICODE_CODEPAGE },
    {
      ProductName: productName,
      CompanyName: '',
      LegalCopyright: '',
      FileDescription: productName,
      InternalName: productName,
      OriginalFilename: `${productName}.exe`,
      FileVersion: packageJson.version,
      ProductVersion: packageJson.version,
    },
  )
  versionInfo.outputToResourceEntries(resources.entries)

  resources.outputResource(exe)
  await writeFile(exePath, Buffer.from(exe.generate()))
}
