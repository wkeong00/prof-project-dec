// Only the fictional demo rolls forward. A shop's actual dates must never change here.
export function demoSlots(now) {
  const local = new Date(now + 8 * 3600000)
  const day = offset => new Date(local.getTime() + offset * 86400000).toISOString().slice(0, 10)
  const saturday = (6 - local.getUTCDay() + 7) % 7 || 7
  // A Saturday just after midnight still precedes today's cutoff. Use an older batch.
  return [0, 1, -14].map((extra, i) => {
    const date = day(saturday + extra)
    const start = i === 1 ? '10:00' : '14:00'
    const end = i === 1 ? '12:00' : '16:00'
    return {
      id: date, open: true,
      start: date + 'T' + start + ':00+08:00',
      end: date + 'T' + end + ':00+08:00',
      cutoff: date + 'T08:00:00+08:00'
    }
  })
}
