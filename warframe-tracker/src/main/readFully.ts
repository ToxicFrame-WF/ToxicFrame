import { readSync } from 'fs'

// readSync can return fewer bytes than asked for: loops until the buffer is full or the file ends
export function readFully(fd: number, buf: Buffer, pos: number, read = readSync): number {
  let got = 0
  while (got < buf.length) {
    const n = read(fd, buf, got, buf.length - got, pos + got)
    if (n <= 0) break
    got += n
  }
  return got
}
