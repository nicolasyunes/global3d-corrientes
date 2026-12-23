// @vitest-environment node
import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  machineGroupOf,
  parseDuration,
  readSlicedFile,
  UNREADABLE,
  UNSLICED,
} from './slicedFile'

// A minimal ZIP, enough for the reader (it doesn't check the CRC).
function zip(
  entries: Record<string, string>,
  stored = false,
  zip64 = false,
): Uint8Array {
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, content] of Object.entries(entries)) {
    const raw = Buffer.from(content)
    const data = stored ? raw : deflateRawSync(raw)
    const id = Buffer.from(name)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(stored ? 0 : 8, 8)
    local.writeUInt16LE(id.length, 26)
    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0)
    dir.writeUInt16LE(stored ? 0 : 8, 10)
    dir.writeUInt32LE(data.length, 20)
    dir.writeUInt32LE(raw.length, 24)
    dir.writeUInt16LE(id.length, 28)
    dir.writeUInt32LE(offset, 42)
    const extra = Buffer.alloc(zip64 ? 28 : 0)
    if (zip64) {
      extra.writeUInt16LE(1, 0)
      extra.writeUInt16LE(24, 2)
      extra.writeBigUInt64LE(BigInt(raw.length), 4)
      extra.writeBigUInt64LE(BigInt(data.length), 12)
      extra.writeBigUInt64LE(BigInt(offset), 20)
      for (const at of [20, 24, 42]) dir.writeUInt32LE(0xffffffff, at)
      dir.writeUInt16LE(28, 30)
    }
    locals.push(local, id, data)
    central.push(dir, id, extra)
    offset += 30 + id.length + data.length
  }
  const dir = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt32LE(dir.length, 12)
  end.writeUInt32LE(zip64 ? 0xffffffff : offset, 16)
  const end64 = Buffer.alloc(zip64 ? 76 : 0)
  if (zip64) {
    end64.writeUInt32LE(0x06064b50, 0)
    end64.writeBigUInt64LE(BigInt(dir.length), 40)
    end64.writeBigUInt64LE(BigInt(offset), 48)
    end64.writeUInt32LE(0x07064b50, 56)
    end64.writeBigUInt64LE(BigInt(offset + dir.length), 64)
  }
  return new Uint8Array(Buffer.concat([...locals, dir, end64, end]))
}

const plate = (i: number, seconds: number, filaments: string) => `
  <plate>
    <metadata key="index" value="${i}"/>
    <metadata key="printer_model_id" value="C12"/>
    <metadata key="prediction" value="${seconds}"/>
    <metadata key="weight" value="120.5"/>
    ${filaments}
  </plate>`
const RED =
  '<filament id="1" type="PLA" color="#FF0000" used_m="30" used_g="100.5" />'
const BLACK =
  '<filament id="2" type="PETG" color="#000000FF" used_m="6" used_g="20" />'
const config = (body: string) => `<?xml version="1.0"?><config>${body}</config>`
const file = (data: Uint8Array | string, name: string) =>
  new File([data as BlobPart], name)

describe('3MF laminado', () => {
  it('lee cada placa con su foto', async () => {
    const plates = await readSlicedFile(
      file(
        zip({
          '3D/3dmodel.model': '<model/>',
          'Metadata/slice_info.config': config(
            plate(1, 3600, RED + BLACK) + plate(2, 90, RED),
          ),
          'Metadata/plate_1.png': 'PNG',
        }),
        'Llavero.3mf',
      ),
    )
    expect(plates).toHaveLength(2)
    expect(plates[0]).toMatchObject({
      index: 1,
      seconds: 3600,
      grams: 120.5,
      printerModel: 'C12',
      filaments: [
        { type: 'PLA', color: '#ff0000', grams: 100.5 },
        { type: 'PETG', color: '#000000', grams: 20 },
      ],
    })
    expect(await plates[0].thumbnail!.text()).toBe('PNG')
    expect(plates[1].thumbnail).toBeNull()
  })
  it('lee entradas sin comprimir', async () => {
    const data = zip(
      { 'Metadata/slice_info.config': config(plate(1, 60, RED)) },
      true,
    )
    expect((await readSlicedFile(file(data, 'a.gcode.3mf')))[0].seconds).toBe(
      60,
    )
  })
  it('lee ZIP64, como lo guarda Bambu Studio', async () => {
    const data = zip(
      { a: 'x', 'Metadata/slice_info.config': config(plate(1, 60, RED)) },
      false,
      true,
    )
    expect((await readSlicedFile(file(data, 'a.3mf')))[0].seconds).toBe(60)
  })
  it('avisa si no está laminado', async () => {
    await expect(
      readSlicedFile(file(zip({ '3D/3dmodel.model': 'x' }), 'a.3mf')),
    ).rejects.toThrow(UNSLICED)
    await expect(
      readSlicedFile(
        file(zip({ 'Metadata/slice_info.config': config('') }), 'a.3mf'),
      ),
    ).rejects.toThrow(UNSLICED)
  })
  it('avisa si está dañado o es otra cosa', async () => {
    await expect(readSlicedFile(file('basura', 'a.3mf'))).rejects.toThrow(
      UNREADABLE,
    )
    await expect(readSlicedFile(file('x', 'foto.png'))).rejects.toThrow(
      UNREADABLE,
    )
    const cut = zip({ 'Metadata/slice_info.config': config(plate(1, 60, RED)) })
    cut.fill(0, 0, 40)
    await expect(readSlicedFile(file(cut, 'a.3mf'))).rejects.toThrow(UNREADABLE)
  })
})

describe('G-code', () => {
  const summary = `
; filament used [g] = 195.93, 0.00, 12.5
; estimated printing time (normal mode) = 1d 20h 34m 6s
; filament_colour = #26A69A;#00C1AE;#F4E2C1
; filament_type = PLA;PLA;PETG
; printer_model = Elegoo Neptune 4 Max
`
  it('lee el resumen y saltea lo que no se usa', async () => {
    const [p] = await readSlicedFile(file(`G1 X1\n${summary}`, 'a.gcode'))
    expect(p.seconds).toBe(86400 + 20 * 3600 + 34 * 60 + 6)
    expect(p.filaments).toEqual([
      { type: 'PLA', color: '#26a69a', grams: 195.93 },
      { type: 'PETG', color: '#f4e2c1', grams: 12.5 },
    ])
    expect(machineGroupOf(p.printerModel)).toBe('cama_grande')
  })
  it('en un archivo largo mira solo las puntas', async () => {
    const [p] = await readSlicedFile(
      file(`; inicio\n${'G1 X1 Y1\n'.repeat(200_000)}${summary}`, 'a.gcode'),
    )
    expect(p.grams).toBeCloseTo(208.43)
  })
  it('sin tiempo no sirve', async () => {
    await expect(readSlicedFile(file('G1 X1', 'a.gcode'))).rejects.toThrow(
      UNREADABLE,
    )
  })
})

it('modelo y duración', () => {
  expect(machineGroupOf('BL-P001')).toBe('multicolor')
  expect(machineGroupOf('N2S')).toBe('multicolor')
  expect(machineGroupOf('Snapmaker U1')).toBe('multicolor')
  expect(machineGroupOf('Elegoo OrangeStorm Giga')).toBe('cama_grande')
  expect(machineGroupOf('Ender 3')).toBeNull()
  expect(machineGroupOf(null)).toBeNull()
  expect(parseDuration('45m 2s')).toBe(2702)
})
