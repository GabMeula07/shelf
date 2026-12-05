import { describe, expect, it } from 'vitest'
import { ipcErrorCode } from '../../src/main/ipc-errors'

describe('ipcErrorCode', () => {
  it('FLOOD do GramJS chega ao renderer como FLOOD_WAIT', () => {
    expect(ipcErrorCode(Object.assign(new Error(), { errorMessage: 'FLOOD', seconds: 90 }))).toBe(
      'FLOOD_WAIT'
    )
  })

  it('mantém o mapeamento de shared/errors', () => {
    expect(ipcErrorCode(new Error('NO_VIDEOS'))).toBe('NO_VIDEOS')
    expect(ipcErrorCode(new Error('lesson not found: x'))).toBe('LESSON_NOT_FOUND')
    expect(ipcErrorCode(new Error('falhou com dado pessoal'))).toBe('UNKNOWN')
  })
})
