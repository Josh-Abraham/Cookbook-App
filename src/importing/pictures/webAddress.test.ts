import { describe, expect, it } from 'vitest'
import { isPublicWebAddress } from './webAddress'

describe('isPublicWebAddress', () => {
  it.each([
    'https://example.com/pic.jpg',
    'http://8.8.8.8/pic.jpg',
    'http://172.15.0.1/',
    'http://172.32.0.1/',
    'http://100.63.0.1/',
    'http://100.128.0.1/',
    'http://169.253.0.1/',
    'http://192.167.0.1/',
    'http://11.0.0.1/',
    'http://[2001:4860:4860::8888]/',
    'http://[::ffff:8.8.8.8]/',
    'http://223.255.255.255/',
    'http://191.255.255.255/',
    'http://192.0.1.1/',
    'http://198.17.255.255/',
    'http://198.20.0.0/',
    'http://[2001:ffff::1]/',
    'http://[2003::1]/',
    'http://[fbff::1]/',
    'https://localhost.example.com/',
    'https://notlocal.com/',
  ])('allows %s', (address) => {
    expect(isPublicWebAddress(address)).toBe(true)
  })

  it.each([
    'http://localhost/',
    'http://LOCALHOST:8080/',
    'http://localhost./',
    'http://app.localhost/',
    'http://printer.local/',
    'http://printer.local./',
    'http://127.0.0.1/',
    'http://127.255.255.254/',
    'http://0.0.0.0/',
    'http://0.1.2.3/',
    'http://10.0.0.1/',
    'http://10.255.255.255/',
    'http://172.16.0.1/',
    'http://172.31.255.255/',
    'http://192.168.0.1/',
    'http://169.254.169.254/latest/meta-data',
    'http://100.64.0.1/',
    'http://100.127.255.255/',
    'http://2130706433/',
    'http://0x7f.0.0.1/',
    'http://0177.0.0.1/',
    'http://127.1/',
    'http://[::1]/',
    'http://[::]/',
    'http://[fc00::1]/',
    'http://[fd12:3456::1]/',
    'http://[fe80::1]/',
    'http://[febf::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:7f00:1]/',
    'http://[::ffff:10.1.2.3]/',
    'http://[::ffff:192.168.1.1]/',
    'http://[::ffff:169.254.169.254]/',
    'http://[::ffff:100.64.0.1]/',
    'http://[::ffff:0.0.0.0]/',
    'http://[0:0:0:0:0:ffff:7f00:1]/',
    'http://[::127.0.0.1]/',
    'http://[64:ff9b::7f00:1]/',
    'http://[2002:7f00:1::]/',
    'http://[2002:a00:1::]/',
    'http://[2002::1]/',
    'http://[::ffff:0:7f00:1]/',
    'http://[::ffff:0:a00:1]/',
    'http://[fec0::1]/',
    'http://[feff::1]/',
    'http://[ff00::1]/',
    'http://[ff02::1]/',
    'http://224.0.0.1/',
    'http://239.255.255.255/',
    'http://192.0.0.1/',
    'http://192.0.0.255/',
    'http://198.18.0.1/',
    'http://198.19.255.255/',
    'http://240.0.0.1/',
    'http://255.255.255.255/',
  ])('blocks %s', (address) => {
    expect(isPublicWebAddress(address)).toBe(false)
  })

  it.each(['ftp://example.com/', 'file:///etc/passwd', 'javascript:alert(1)', 'not a url', '', '/relative.jpg'])('blocks the non-web address %s', (address) => {
    expect(isPublicWebAddress(address)).toBe(false)
  })
})
