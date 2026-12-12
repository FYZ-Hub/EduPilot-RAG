import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { defineComponent, h } from 'vue'

import SourceEvidenceCard from './SourceEvidenceCard.vue'

function mountCards(count = 3) {
  return mount(
    defineComponent({
      setup() {
        return () =>
          h(
            'section',
            Array.from({ length: count }, (_, index) =>
              h(SourceEvidenceCard, {
                key: index,
                chunkId: `chunk-${index}`,
                index: 1,
                fileName: `培养方案-${index}.pdf`,
                pageNumber: index + 1,
                quote: `第 ${index + 1} 条原文`,
                collapsible: true,
              }),
            ),
          )
      },
    }),
    { global: { plugins: [ElementPlus] } },
  )
}

describe('SourceEvidenceCard', () => {
  it('gives every card on the page a unique quote id wired to its own toggle', () => {
    const wrapper = mountCards(3)
    const cards = wrapper.findAll('.ep-evidence-card')
    const toggles = wrapper.findAll('.ep-evidence-card__toggle')

    expect(cards).toHaveLength(3)
    expect(toggles).toHaveLength(3)

    const quoteIds = cards.map((card) => card.find('.ep-evidence-card__quote').attributes('id'))
    expect(new Set(quoteIds).size).toBe(quoteIds.length)
    expect(quoteIds.every((id) => Boolean(id))).toBe(true)

    toggles.forEach((toggle, index) => {
      const quoteId = toggle.attributes('aria-controls')
      expect(quoteId).toBe(quoteIds[index])
      expect(cards[index]?.find('.ep-evidence-card__quote').attributes('id')).toBe(quoteId)
      expect(toggle.attributes('aria-expanded')).toBe('false')
    })
  })

  it('expands only the clicked card and leaves the others collapsed', async () => {
    const wrapper = mountCards(3)
    const toggles = wrapper.findAll('.ep-evidence-card__toggle')
    const quotes = wrapper.findAll('.ep-evidence-card__quote')

    await toggles[1]!.trigger('click')

    expect(toggles[1]!.attributes('aria-expanded')).toBe('true')
    expect(toggles[0]!.attributes('aria-expanded')).toBe('false')
    expect(toggles[2]!.attributes('aria-expanded')).toBe('false')
    expect(quotes[1]!.isVisible()).toBe(true)
    expect(quotes[0]!.isVisible()).toBe(false)
    expect(quotes[2]!.isVisible()).toBe(false)
  })
})
