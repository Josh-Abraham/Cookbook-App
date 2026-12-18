import { describe, expect, it } from 'vitest'
import type { FileImportOutcome, PasteImportResult, RecipeDraft } from '../importing'
import { noticeFor } from './importNotice'

const draft: RecipeDraft = { title: 'Pie', totalTime: '', yield: '', ingredients: ['apple'], instructions: ['bake'], notes: '' }
const scanned: FileImportOutcome = { kind: 'complete', draft, readVia: 'ocr', handwritingReader: 'not_needed' }

describe('noticeFor', () => {
  it.each(['clipboard', 'text'] as const)('says nothing about a complete %s import', (source) => {
    const pasted: PasteImportResult = { kind: 'complete', draft, source }
    expect(noticeFor(pasted, null)).toBeNull()
  })

  it('names what a pasted recipe is missing, without where it came from', () => {
    const partial: PasteImportResult = { kind: 'partial', draft, missing: ['ingredients', 'instructions'], source: 'text' }
    expect(noticeFor(partial, null)).toBe('The recipe is missing: ingredients, instructions. Add what is missing before saving.')
  })

  it('asks for a proofread of scanned text', () => {
    expect(noticeFor(scanned, 'a photo')).toBe('Read from a photo. Check for misread words.')
  })

  it('asks for a check of handwriting', () => {
    expect(noticeFor({ ...scanned, handwritingReader: 'used' }, 'a photo')).toBe('Read from handwriting. Check quantities and spelling.')
  })
})
