import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HashRouter } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import { AppRoutes } from './App'
import { thisMonth, today } from './lib/months'
import { clearAll, getRecord, listLive } from './storage/db'
import { addCategory, addGroup, createAccount, saveTransaction } from './storage/records'

function renderApp(path = '/') {
  window.location.hash = path
  return render(
    <HashRouter>
      <AppRoutes />
    </HashRouter>,
  )
}

beforeEach(async () => {
  await clearAll()
  localStorage.clear()
  sessionStorage.clear()
})

async function setUp() {
  const group = await addGroup('Alltag')
  const food = await addCategory(group, 'Lebensmittel')
  const fun = await addCategory(group, 'Ausgehen')
  const giro = await createAccount('Girokonto', 100000, today())
  return { food, fun, giro }
}

test('first start: a new account with starter categories', async () => {
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Neu anfangen' }))
  await user.type(screen.getByLabelText('Name'), 'Girokonto')
  await user.type(screen.getByLabelText('Kontostand heute'), '1.250,00')
  await user.click(screen.getByRole('button', { name: 'Anlegen' }))
  expect(await screen.findByText('1.250,00 €')).toBeInTheDocument()
  expect(await screen.findByText('Zu verteilen')).toBeInTheDocument()
  expect(await screen.findByText('Lebensmittel')).toBeInTheDocument()
})

test('quick add: amount, earlier payee brings its category, saved as expense', async () => {
  const user = userEvent.setup()
  const { food, giro } = await setUp()
  await saveTransaction({ accountId: giro, date: '2026-01-05', amount: -500, payee: 'Rewe', categoryId: food, memo: '', cleared: 'open' })
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Neue Buchung' }))
  const dialog = screen.getByRole('dialog', { name: 'Neue Buchung' })
  expect(within(dialog).getByLabelText('Betrag')).toHaveFocus()
  await user.keyboard('12,34')
  await user.type(within(dialog).getByLabelText('Empfänger'), 'Re')
  await user.click(await within(dialog).findByRole('button', { name: 'Rewe' }))
  expect(within(dialog).getByLabelText('Kategorie')).toHaveValue(food)
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  const saved = (await listLive('transactions')).find((t) => t.amount === -1234)!
  expect(saved).toMatchObject({ payee: 'Rewe', categoryId: food, accountId: giro, date: today(), cleared: 'open' })
})

test('a payee typed out in full brings its category without a tap', async () => {
  const user = userEvent.setup()
  const { food, giro } = await setUp()
  await saveTransaction({ accountId: giro, date: '2026-01-05', amount: -500, payee: 'Rewe', categoryId: food, memo: '', cleared: 'open' })
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Neue Buchung' }))
  const dialog = screen.getByRole('dialog', { name: 'Neue Buchung' })
  await user.keyboard('3')
  await user.type(within(dialog).getByLabelText('Empfänger'), 'rewe')
  await waitFor(() => expect(within(dialog).getByLabelText('Kategorie')).toHaveValue(food))
})

test('a category in the minus is pointed out and can be covered from „Zu verteilen“', async () => {
  const user = userEvent.setup()
  const { food, giro } = await setUp()
  await saveTransaction({ accountId: giro, date: today(), amount: -1500, payee: 'Rewe', categoryId: food, memo: '', cleared: 'open' })
  renderApp('/budget')
  expect(await screen.findByText('„Lebensmittel“ ist im Minus')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Aus „Zu verteilen“ decken (15,00 €)' }))
  expect(await screen.findByText('15,00 € aus „Zu verteilen“ ausgeglichen')).toBeInTheDocument()
  expect(screen.queryByText('„Lebensmittel“ ist im Minus')).not.toBeInTheDocument()
})

test('the report shows spending per month and per category, and one month on a tap', async () => {
  const user = userEvent.setup()
  const { food, fun, giro } = await setUp()
  await saveTransaction({ accountId: giro, date: today(), amount: -1500, payee: 'Rewe', categoryId: food, memo: '', cleared: 'open' })
  await saveTransaction({ accountId: giro, date: today(), amount: -4500, payee: 'Kino', categoryId: fun, memo: '', cleared: 'open' })
  renderApp('/budget')
  await user.click(await screen.findByRole('link', { name: 'Ausgaben im Überblick' }))
  expect(await screen.findByRole('heading', { name: 'Ausgaben' })).toBeInTheDocument()
  const rows = screen.getAllByRole('row').slice(1)
  expect(rows.map((r) => r.textContent)).toEqual(['Ausgehen45,00 €75 %', 'Lebensmittel15,00 €25 %'])
  await user.click(screen.getByRole('radio', { name: '3 Monate' }))
  // Everything was booked this month: the average counts that month only.
  expect(screen.getByText('im Schnitt pro Monat · zusammen 60,00 €').previousSibling).toHaveTextContent('60,00 €')
  const now = screen.getAllByRole('button', { pressed: false }).at(-1)!
  await user.click(now)
  expect(now).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Alle 3 Monate' })).toBeInTheDocument()
})

test('a wrong amount is not saved', async () => {
  const user = userEvent.setup()
  await setUp()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Neue Buchung' }))
  await user.keyboard('abc')
  await user.click(screen.getByRole('button', { name: 'Speichern' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Bitte einen Betrag eingeben')
  expect(await listLive('transactions')).toHaveLength(1)
})

test('assigning money in the budget lowers „Zu verteilen“', async () => {
  const user = userEvent.setup()
  const { food } = await setUp()
  renderApp()
  const input = await screen.findByLabelText('Zugewiesen für Lebensmittel')
  await user.click(input)
  await user.keyboard('250{Enter}')
  await waitFor(async () => expect((await getRecord('assignments', `${thisMonth()}:${food}`))?.amount).toBe(25000))
  expect(await screen.findByText('750,00 €')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Verfügbar in Lebensmittel: 250,00 €' })).toBeInTheDocument()
})

test('typing +25 or -10 into the assign field changes the amount', async () => {
  const user = userEvent.setup()
  const { food } = await setUp()
  renderApp()
  const input = await screen.findByLabelText('Zugewiesen für Lebensmittel')
  await user.click(input)
  await user.keyboard('50{Enter}')
  await waitFor(async () => expect((await getRecord('assignments', `${thisMonth()}:${food}`))?.amount).toBe(5000))
  await user.click(input)
  await user.keyboard('+25{Enter}')
  await waitFor(async () => expect((await getRecord('assignments', `${thisMonth()}:${food}`))?.amount).toBe(7500))
  await user.click(input)
  await user.keyboard('-10{Enter}')
  await waitFor(async () => expect((await getRecord('assignments', `${thisMonth()}:${food}`))?.amount).toBe(6500))
})

test('moving money from one category to another', async () => {
  const user = userEvent.setup()
  const { food, fun } = await setUp()
  renderApp()
  const input = await screen.findByLabelText('Zugewiesen für Lebensmittel')
  await user.click(input)
  await user.keyboard('100{Enter}')
  await user.click(await screen.findByRole('button', { name: 'Verfügbar in Lebensmittel: 100,00 €' }))
  const dialog = screen.getByRole('dialog', { name: 'Geld verschieben' })
  await user.clear(within(dialog).getByLabelText('Betrag'))
  await user.type(within(dialog).getByLabelText('Betrag'), '40')
  await user.selectOptions(within(dialog).getByLabelText('Nach'), fun)
  await user.click(within(dialog).getByRole('button', { name: 'Verschieben' }))
  await waitFor(async () => expect((await getRecord('assignments', `${thisMonth()}:${fun}`))?.amount).toBe(4000))
  expect((await getRecord('assignments', `${thisMonth()}:${food}`))?.amount).toBe(6000)
})

test('reconciling with a different bank balance adds one adjustment', async () => {
  const user = userEvent.setup()
  const { giro } = await setUp()
  renderApp(`/konten/${giro}`)
  await user.click(await screen.findByRole('button', { name: 'Bank zeigt anderen Betrag' }))
  const dialog = screen.getByRole('dialog', { name: 'Konto abgleichen' })
  const field = within(dialog).getByLabelText('Kontostand laut Bank')
  await user.clear(field)
  await user.type(field, '990')
  expect(within(dialog).getByText('−10,00 €')).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Abgleichen' }))
  await waitFor(async () => expect((await listLive('transactions')).find((t) => t.payee === 'Abgleich')?.amount).toBe(-1000))
  expect(await screen.findAllByLabelText('Abgeglichen')).toHaveLength(2)
})

test('„Mit Konto abgeglichen“ locks the confirmed ones in one tap and notes the day', async () => {
  const user = userEvent.setup()
  const { giro } = await setUp()
  renderApp(`/konten/${giro}`)
  expect(await screen.findByText('Noch nie abgeglichen')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Mit Konto abgeglichen' }))
  expect(await screen.findByText('✓ Abgeglichen mit 1.000,00 €')).toBeInTheDocument()
  await waitFor(async () => expect((await listLive('transactions')).every((t) => t.cleared === 'reconciled')).toBe(true))
  expect((await getRecord('accounts', giro))?.reconciledAt).toBe(today())
})

test('a booking dated later waits under „In Zukunft“ and does not count in the balance yet', async () => {
  const { food, giro } = await setUp()
  const later = new Date()
  later.setDate(later.getDate() + 3)
  await saveTransaction({ accountId: giro, date: today(later), amount: -2500, payee: 'Konzert', categoryId: food, memo: '', cleared: 'open' })
  renderApp(`/konten/${giro}`)
  const upcoming = await screen.findByRole('region', { name: 'In Zukunft' })
  expect(within(upcoming).getByRole('button', { name: /Konzert/ })).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Aktuell' })).queryByRole('button', { name: /Konzert/ })).not.toBeInTheDocument()
  expect(screen.getAllByText('1.000,00 €').length).toBeGreaterThan(0)
})

test('ticking a transaction as cleared', async () => {
  const user = userEvent.setup()
  const { food, giro } = await setUp()
  const id = await saveTransaction({ accountId: giro, date: today(), amount: -500, payee: 'Bäcker', categoryId: food, memo: '', cleared: 'open' })
  renderApp(`/konten/${giro}`)
  await user.click(await screen.findByRole('button', { name: 'Offen, antippen zum Bestätigen' }))
  await waitFor(async () => expect((await getRecord('transactions', id))?.cleared).toBe('cleared'))
})

test('editing keeps the sign: a refund stays income, a negative opening balance stays negative', async () => {
  const user = userEvent.setup()
  const { food } = await setUp()
  const card = await createAccount('Kreditkarte', -50000, today())
  const refund = await saveTransaction({ accountId: card, date: today(), amount: 500, payee: 'Rückgabe', categoryId: food, memo: '', cleared: 'open' })
  renderApp(`/konten/${card}`)
  for (const title of ['Anfangssaldo', 'Rückgabe']) {
    await user.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) }))
    const dialog = screen.getByRole('dialog', { name: 'Buchung bearbeiten' })
    await user.type(within(dialog).getByLabelText('Notiz'), 'x')
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  }
  const all = await listLive('transactions')
  expect(all.find((t) => t.payee === 'Anfangssaldo' && t.accountId === card)?.amount).toBe(-50000)
  expect((await getRecord('transactions', refund))?.amount).toBe(500)
})

test('editing the receiving half of a transfer keeps its direction', async () => {
  const user = userEvent.setup()
  const { giro } = await setUp()
  const cash = await createAccount('Bargeld', 0, today())
  await saveTransaction({ accountId: giro, date: today(), amount: -1000, payee: '', categoryId: null, memo: '', cleared: 'open', transferAccountId: cash })
  renderApp(`/konten/${cash}`)
  await user.click(await screen.findByRole('button', { name: /^Umbuchung von Girokonto/ }))
  const dialog = screen.getByRole('dialog', { name: 'Buchung bearbeiten' })
  expect(within(dialog).getByLabelText('Von Konto')).toHaveValue(giro)
  expect(within(dialog).getByLabelText('Nach Konto')).toHaveValue(cash)
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  const all = await listLive('transactions')
  expect(all.find((t) => t.accountId === cash && t.transferId)?.amount).toBe(1000)
  expect(all.find((t) => t.accountId === giro && t.transferId)?.amount).toBe(-1000)
})

test('an expense needs a category', async () => {
  const user = userEvent.setup()
  await setUp()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Neue Buchung' }))
  await user.keyboard('5')
  await user.click(screen.getByRole('button', { name: 'Speichern' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Bitte eine Kategorie wählen')
})

test('leaving the assign field untouched does not write the old value back', async () => {
  const user = userEvent.setup()
  const { food } = await setUp()
  renderApp()
  const input = await screen.findByLabelText('Zugewiesen für Lebensmittel')
  await user.click(input)
  // Meanwhile another device assigned money.
  const { mergeIncoming } = await import('./storage/db')
  await mergeIncoming({ assignments: [{ id: `${thisMonth()}:${food}`, month: thisMonth(), categoryId: food, amount: 7700, updatedAt: '2099-01-01T00:00:00.000Z' }] })
  window.dispatchEvent(new Event('mb:synced'))
  await screen.findByRole('button', { name: 'Verfügbar in Lebensmittel: 77,00 €' })
  await user.tab()
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect((await getRecord('assignments', `${thisMonth()}:${food}`))?.amount).toBe(7700)
  expect((await getRecord('assignments', `${thisMonth()}:${food}`))?.updatedAt).toBe('2099-01-01T00:00:00.000Z')
})

test('splitting a purchase over two categories', async () => {
  const user = userEvent.setup()
  const { food, fun, giro } = await setUp()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Neue Buchung' }))
  const dialog = screen.getByRole('dialog', { name: 'Neue Buchung' })
  await user.keyboard('50')
  await user.selectOptions(within(dialog).getByLabelText('Kategorie'), food)
  await user.click(within(dialog).getByRole('button', { name: 'Aufteilen' }))
  expect(within(dialog).getByLabelText('Betrag Teil 1')).toHaveValue('50,00')
  await user.clear(within(dialog).getByLabelText('Betrag Teil 1'))
  await user.type(within(dialog).getByLabelText('Betrag Teil 1'), '30')
  expect(within(dialog).getByRole('status')).toHaveTextContent('Noch 20,00 €')
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Kategorie und einen Betrag')
  await user.selectOptions(within(dialog).getByLabelText('Kategorie Teil 2'), fun)
  await user.type(within(dialog).getByLabelText('Betrag Teil 2'), '20')
  expect(within(dialog).getByRole('status')).toHaveTextContent('Alles verteilt')
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  const saved = (await listLive('transactions')).find((t) => t.amount === -5000)!
  expect(saved).toMatchObject({ accountId: giro, categoryId: 'split', splits: [{ categoryId: food, amount: -3000 }, { categoryId: fun, amount: -2000 }] })
  expect(await screen.findByRole('button', { name: 'Verfügbar in Ausgehen: −20,00 €' })).toBeInTheDocument()
})

test('a monthly rent: added under Buchungen, entered right away, listed there, and can be ended', async () => {
  const user = userEvent.setup()
  const { giro } = await setUp()
  const group = await addGroup('Fixkosten')
  const rent = await addCategory(group, 'Miete')
  renderApp('/buchungen')
  await user.click(await screen.findByRole('button', { name: '+ Wiederkehrend' }))
  const dialog = screen.getByRole('dialog', { name: 'Neue Buchung' })
  expect(within(dialog).getByLabelText('Wiederholen')).toHaveValue('month')
  await user.keyboard('850')
  await user.type(within(dialog).getByLabelText('Empfänger'), 'Vermieter')
  await user.selectOptions(within(dialog).getByLabelText('Kategorie'), rent)
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await waitFor(async () => expect((await listLive('transactions')).find((t) => t.payee === 'Vermieter')).toMatchObject({ accountId: giro, amount: -85000, date: today(), cleared: 'open' }))

  const ledger = await screen.findByRole('region', { name: 'Aktuell' })
  expect(await within(ledger).findByRole('button', { name: /Vermieter.*Miete/ })).toBeInTheDocument()
  // The next date waits above the ledger, under „In Zukunft“.
  const upcoming = await screen.findByRole('region', { name: 'In Zukunft' })
  await user.click(within(upcoming).getByRole('button', { name: /Vermieter.*Jeden Monat/ }))
  const edit = screen.getByRole('dialog', { name: 'Wiederholung bearbeiten' })
  await user.click(within(edit).getByRole('button', { name: 'Beenden' }))
  await user.click(within(edit).getByRole('button', { name: 'Wirklich beenden' }))
  await waitFor(async () => expect(await listLive('schedules')).toEqual([]))
  expect(await listLive('transactions')).toHaveLength(2)
})

test('on the phone the app opens with the entry form and shows no budget numbers', async () => {
  const user = userEvent.setup()
  const { food } = await setUp()
  const original = window.matchMedia
  window.matchMedia = ((query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {} })) as never
  try {
    renderApp()
    const form = await screen.findByRole('form', { name: 'Eintragen' })
    expect(screen.queryByText('Zu verteilen')).not.toBeInTheDocument()
    expect(screen.queryByText(/1\.000,00/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Neue Buchung' })).not.toBeInTheDocument()
    expect(within(form).getByLabelText('Betrag')).toHaveFocus()
    await user.keyboard('3,80')
    await user.type(within(form).getByLabelText('Empfänger'), 'Bäcker')
    await user.selectOptions(within(form).getByLabelText('Kategorie'), food)
    await user.click(within(form).getByRole('button', { name: 'Speichern' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Gespeichert: −3,80 € · Bäcker')
    expect(screen.getByLabelText('Betrag')).toHaveValue('')
    expect((await listLive('transactions')).find((t) => t.payee === 'Bäcker')?.amount).toBe(-380)
  } finally {
    window.matchMedia = original
  }
})

test('a monthly goal shows what is missing, and „Ziele auffüllen“ assigns it', async () => {
  const user = userEvent.setup()
  const { food } = await setUp()
  renderApp('/budget')
  await user.click(await screen.findByRole('button', { name: 'Lebensmittel, Ziel setzen' }))
  const dialog = screen.getByRole('dialog', { name: 'Ziel für „Lebensmittel“' })
  await user.type(within(dialog).getByLabelText('Betrag pro Monat'), '300')
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  expect(await screen.findByText('noch 300,00 € diesen Monat')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Ziele auffüllen (300,00 €)' }))
  await waitFor(async () => expect((await getRecord('assignments', `${thisMonth()}:${food}`))?.amount).toBe(30000))
  expect(await screen.findByText('Ziel erreicht')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('300,00 € auf Ziele verteilt')
  expect(screen.queryByRole('button', { name: /Ziele auffüllen/ })).not.toBeInTheDocument()
})

test('a goal needs an amount above 0 and can be removed again', async () => {
  const user = userEvent.setup()
  const { food } = await setUp()
  renderApp('/budget')
  await user.click(await screen.findByRole('button', { name: 'Lebensmittel, Ziel setzen' }))
  let dialog = screen.getByRole('dialog', { name: 'Ziel für „Lebensmittel“' })
  await user.click(within(dialog).getByRole('radio', { name: 'Bis Monat' }))
  await user.type(within(dialog).getByLabelText('Zielbetrag'), '0')
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('über 0')
  await user.clear(within(dialog).getByLabelText('Zielbetrag'))
  await user.type(within(dialog).getByLabelText('Zielbetrag'), 'abc')
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  expect((await getRecord('categories', food))?.goal).toBeUndefined()
  await user.clear(within(dialog).getByLabelText('Zielbetrag'))
  await user.type(within(dialog).getByLabelText('Zielbetrag'), '120')
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  await waitFor(async () => expect((await getRecord('categories', food))?.goal).toMatchObject({ kind: 'by-date', amount: 12000 }))
  await user.click(await screen.findByRole('button', { name: 'Lebensmittel, Ziel ändern' }))
  dialog = screen.getByRole('dialog', { name: 'Ziel für „Lebensmittel“' })
  await user.click(within(dialog).getByRole('button', { name: 'Ziel löschen' }))
  await waitFor(async () => expect((await getRecord('categories', food))?.goal).toBeUndefined())
})

test('a used category can be deleted: its transactions move to another category', async () => {
  const user = userEvent.setup()
  const { food, fun, giro } = await setUp()
  const id = await saveTransaction({ accountId: giro, date: today(), amount: -500, payee: 'Kino', categoryId: fun, memo: '', cleared: 'open' })
  renderApp('/einstellungen')
  await user.click(await screen.findByRole('button', { name: '„Ausgehen“ löschen' }))
  const dialog = screen.getByRole('dialog', { name: '„Ausgehen“ löschen?' })
  await user.click(within(dialog).getByRole('button', { name: 'Löschen' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('wohin')
  await user.selectOptions(within(dialog).getByLabelText('Neue Kategorie'), food)
  await user.click(within(dialog).getByRole('button', { name: 'Löschen' }))
  await waitFor(async () => expect((await getRecord('transactions', id))?.categoryId).toBe(food))
  expect((await getRecord('categories', fun))?.deleted).toBe(true)
})

test('a yearly goal shows its due month; a group can be ordered by due date', async () => {
  const user = userEvent.setup()
  await setUp()
  renderApp('/budget')
  await user.click(await screen.findByRole('button', { name: 'Ausgehen, Ziel setzen' }))
  const dialog = screen.getByRole('dialog', { name: 'Ziel für „Ausgehen“' })
  await user.click(within(dialog).getByRole('radio', { name: 'Jährlich' }))
  await user.type(within(dialog).getByLabelText('Betrag pro Jahr'), '120')
  await user.selectOptions(within(dialog).getByLabelText('Fällig im'), '1')
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }))
  expect(await screen.findByText(/120,00 € im Januar/)).toBeInTheDocument()
  const names = () => screen.getAllByRole('button', { name: /, Ziel (setzen|ändern)$/ }).map((b) => b.textContent)
  expect(names()).toEqual(['Lebensmittel', 'Ausgehen'])
  window.location.hash = '/einstellungen'
  await user.click(await screen.findByRole('button', { name: 'Nach Fälligkeit' }))
  window.location.hash = '/budget'
  await waitFor(() => expect(names()).toEqual(['Ausgehen', 'Lebensmittel']))
})

test('ticking several categories gives each the same amount', async () => {
  const user = userEvent.setup()
  const { food, fun } = await setUp()
  renderApp('/budget')
  await user.click(await screen.findByLabelText('Alle in „Alltag“ auswählen'))
  const bar = screen.getByRole('region', { name: 'Auswahl' })
  expect(bar).toHaveTextContent('2 Kategorien')
  await user.type(within(bar).getByLabelText('Betrag für jede ausgewählte Kategorie'), '25')
  await user.click(within(bar).getByRole('button', { name: 'Je dazu' }))
  await waitFor(async () => expect((await getRecord('assignments', `${thisMonth()}:${fun}`))?.amount).toBe(2500))
  expect((await getRecord('assignments', `${thisMonth()}:${food}`))?.amount).toBe(2500)
  await user.click(within(bar).getByRole('button', { name: 'Auswahl aufheben' }))
  expect(screen.queryByRole('region', { name: 'Auswahl' })).not.toBeInTheDocument()
})

test('„Neustart“ asks for every balance, saves the old state first and starts with an empty budget', async () => {
  const user = userEvent.setup()
  const createUrl = vi.fn(() => 'blob:x')
  Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() })
  const { food, giro } = await setUp()
  await saveTransaction({ accountId: giro, date: today(), amount: -1500, payee: 'Rewe', categoryId: food, memo: '', cleared: 'open' })
  renderApp('/einstellungen')
  await user.click(await screen.findByRole('button', { name: 'Neu starten …' }))
  const dialog = screen.getByRole('dialog', { name: 'Neu starten' })
  await user.click(within(dialog).getByRole('button', { name: 'Neu starten' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Bitte den Kontostand von „Girokonto“ eingeben')
  expect(createUrl).not.toHaveBeenCalled()
  expect(await listLive('transactions')).toHaveLength(2)

  await user.type(within(dialog).getByLabelText('Girokonto: Kontostand heute'), '845,20')
  await user.click(within(dialog).getByRole('button', { name: 'Neu starten' }))
  expect(await screen.findByText('845,20 €')).toBeInTheDocument()
  expect(createUrl).toHaveBeenCalledOnce()
  expect(await screen.findByText('Lebensmittel')).toBeInTheDocument()
  expect(await listLive('transactions')).toHaveLength(1)
})

test('without a backup nothing is restarted', async () => {
  const user = userEvent.setup()
  Object.assign(URL, {
    createObjectURL: () => {
      throw new Error('no space')
    },
  })
  await setUp()
  renderApp('/einstellungen')
  await user.click(await screen.findByRole('button', { name: 'Neu starten …' }))
  await user.type(screen.getByLabelText('Girokonto: Kontostand heute'), '1')
  await user.click(screen.getByRole('button', { name: 'Neu starten' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Es wurde nichts geändert')
  expect((await listLive('transactions'))[0].amount).toBe(100000)
})
