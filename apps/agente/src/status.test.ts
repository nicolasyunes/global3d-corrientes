import { describe, expect, it } from 'vitest'
import { fromBambu, fromKlipper, OFFLINE } from './status'

describe('estado de las impresoras', () => {
  it('Bambu: minutos a segundos', () => {
    expect(
      fromBambu({
        gcode_state: 'RUNNING',
        mc_percent: 42,
        mc_remaining_time: 90,
        subtask_name: 'vaso',
      }),
    ).toEqual({
      state: 'printing',
      file_name: 'vaso',
      progress: 42,
      remaining_seconds: 5400,
    })
  })

  it('Bambu: sin estado conocido queda sin señal', () => {
    expect(fromBambu({ mc_percent: 10 })).toEqual(OFFLINE)
  })

  it('Klipper: proyecta lo que falta', () => {
    expect(
      fromKlipper({
        print_stats: {
          state: 'printing',
          filename: 'a.gcode',
          print_duration: 600,
        },
        virtual_sdcard: { progress: 0.25 },
      }).remaining_seconds,
    ).toBe(1800)
  })
})
