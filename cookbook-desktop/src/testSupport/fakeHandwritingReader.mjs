// A stand-in for llama-mtmd-cli, run through node. FAKE_MODE picks the behaviour; FAKE_PIDFILE gets the child's pid; FAKE_LOGFILE gets start and end lines.
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const mode = process.env.FAKE_MODE ?? 'echo'
const text = process.env.FAKE_TEXT ?? 'fake text'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

if (process.env.FAKE_PIDFILE) writeFileSync(process.env.FAKE_PIDFILE, String(process.pid))
if (process.env.FAKE_LOGFILE) appendFileSync(process.env.FAKE_LOGFILE, `start ${text} ${Date.now()}\n`)
const logEnd = () => {
  if (process.env.FAKE_LOGFILE) appendFileSync(process.env.FAKE_LOGFILE, `end ${text} ${Date.now()}\n`)
}

function writeAll(stream, data) {
  return new Promise((resolve) => (stream.write(data) ? resolve() : stream.once('drain', resolve)))
}

async function main() {
  switch (mode) {
    case 'echo':
      process.stdout.write(text)
      return
    case 'echo_slow':
      await sleep(150)
      process.stdout.write(text)
      return
    case 'report': {
      const args = process.argv.slice(2)
      const image = args[args.indexOf('--image') + 1]
      const bytes = readFileSync(image)
      process.stdout.write(
        JSON.stringify({
          args,
          cwd: process.cwd(),
          env: process.env,
          cwdEntries: readdirSync(process.cwd()),
          imageHex: bytes.toString('hex'),
        }),
      )
      return
    }
    case 'stdin':
      process.stdin.resume()
      await new Promise((resolve) => process.stdin.once('end', resolve))
      process.stdout.write('stdin closed')
      return
    case 'sleep':
      await sleep(120_000)
      return
    case 'sleep_ignoring_sigterm':
      process.on('SIGTERM', () => undefined)
      await sleep(120_000)
      return
    case 'crash':
      process.stdout.write(text)
      process.exitCode = Number(process.env.FAKE_EXIT ?? 3)
      return
    case 'kill_self':
      process.kill(process.pid, 'SIGKILL')
      await sleep(10_000)
      return
    case 'split_bytes': {
      const bytes = Buffer.from(text, 'utf8')
      for (const byte of bytes) {
        await writeAll(process.stdout, Buffer.from([byte]))
        await sleep(2)
      }
      return
    }
    case 'flood': {
      const chunk = Buffer.from(text.repeat(Math.ceil(64_000 / Math.max(1, text.length))))
      for (;;) await writeAll(process.stdout, chunk)
    }
    case 'stderr_flood': {
      const chunk = Buffer.alloc(1_000_000, 0x65)
      for (let index = 0; index < 8; index += 1) await writeAll(process.stderr, chunk)
      process.stdout.write(text)
      return
    }
    default:
      process.stderr.write(`unknown mode ${mode}`)
      process.exitCode = 99
  }
}

process.on('exit', logEnd)
await main()
