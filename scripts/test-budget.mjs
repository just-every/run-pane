import budget from '../test-budget.json' with { type: 'json' }

export default async function* testBudget(events) {
  for await (const { type, data } of events) {
    if (type !== 'test:summary' || data.file) continue
    const count = data.counts.tests
    yield `# Test budget: ${count}/${budget.cap}\n`
    if (count > budget.cap) throw new Error(`Test budget exceeded by ${count - budget.cap}.`)
  }
}
