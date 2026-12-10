const indiaDateFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
    day: "numeric"
})

function getIndiaDate(date) {
    const parts = indiaDateFormatter.formatToParts(date)

    return {
        year: Number(parts.find(part => part.type === "year").value),
        month: Number(parts.find(part => part.type === "month").value),
        day: Number(parts.find(part => part.type === "day").value)
    }
}

function matchesAnnualDate(month, day, today) {
    if (month !== today.month) return false

    const isLeapYear = new Date(Date.UTC(today.year, 1, 29)).getUTCDate() === 29
    const celebrationDay = month === 2 && day === 29 && !isLeapYear ? 28 : day

    return celebrationDay === today.day
}

function isBirthdayOn(dob, today) {
    return Boolean(dob && matchesAnnualDate(dob.getUTCMonth() + 1, dob.getUTCDate(), today))
}

function getAnniversaryYears(createdAt, now = new Date()) {
    if (!createdAt) return 0

    const joined = getIndiaDate(createdAt)
    const today = getIndiaDate(now)
    const years = today.year - joined.year

    return years > 0 && matchesAnnualDate(joined.month, joined.day, today) ? years : 0
}

function getPendingCelebration(user, now = new Date()) {
    const today = getIndiaDate(now)
    const birthday = user.birthdayPopupDismissedYear !== today.year && isBirthdayOn(user.dob, today)
    const anniversaryYears = user.anniversaryPopupDismissedYear === today.year
        ? 0
        : getAnniversaryYears(user.createdAt, now)

    if (!birthday && !anniversaryYears) return null

    const id = `${user._id}:${today.year}:${Number(birthday)}:${anniversaryYears}`
    return { id, year: today.year, birthday, anniversaryYears }
}

function profileWithCelebration(user) {
    const profile = { ...user, celebration: getPendingCelebration(user) }
    delete profile.password
    return profile
}

module.exports = { getIndiaDate, isBirthdayOn, getAnniversaryYears, getPendingCelebration, profileWithCelebration }
