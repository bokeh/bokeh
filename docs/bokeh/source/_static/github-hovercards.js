(() => {
  const cacheURL = new URL("github-link-cards.json", document.currentScript.src)
  const githubLink = /^https:\/\/github\.com\/bokeh\/bokeh\/(pull|issues)\/([1-9][0-9]*)\/?(?:[?#].*)?$/
  const card = document.createElement("div")
  card.id = "bokeh-github-link-card"
  card.className = "github-link-card"
  card.setAttribute("role", "tooltip")
  card.hidden = true

  const details = document.createElement("div")
  details.className = "github-link-card__details"
  const reference = document.createElement("span")
  const state = document.createElement("span")
  state.className = "github-link-card__state"
  details.append(reference, state)
  const title = document.createElement("div")
  title.className = "github-link-card__title"
  card.append(details, title)

  let cache
  let hovered
  let focused
  let active
  let describedBy

  function findLink(target) {
    const link = target instanceof Element && target.closest("a[href]")
    return link && githubLink.test(link.href) ? link : undefined
  }

  function hide() {
    if (active && !card.hidden) {
      if (describedBy === null) {
        active.removeAttribute("aria-describedby")
      } else {
        active.setAttribute("aria-describedby", describedBy)
      }
    }
    card.hidden = true
  }

  function position() {
    if (card.hidden) {
      return
    }
    const anchor = active.getBoundingClientRect()
    const margin = 8
    const left = Math.min(anchor.left, window.innerWidth - card.offsetWidth - margin)
    const below = anchor.bottom + margin
    const top = below + card.offsetHeight <= window.innerHeight ? below : anchor.top - card.offsetHeight - margin
    card.style.left = `${Math.max(margin, left)}px`
    card.style.top = `${Math.max(margin, top)}px`
  }

  async function update() {
    const link = hovered ?? focused
    if (active === link) {
      return
    }
    hide()
    active = link
    if (!link) {
      return
    }

    const [, kind, number] = link.href.match(githubLink)
    cache ??= fetch(cacheURL).then((response) => response.ok ? response.json() : {}).catch(() => ({}))
    const entry = (await cache)[number]
    if (active !== link || !entry) {
      return
    }

    reference.textContent = `${kind === "pull" ? "Pull request" : "Issue"} #${number}`
    title.textContent = entry[0]
    state.textContent = entry[1]
    state.hidden = entry[1] === "Merged"
    if (!card.isConnected) {
      document.body.append(card)
    }
    describedBy = link.getAttribute("aria-describedby")
    link.setAttribute("aria-describedby", [describedBy, card.id].filter(Boolean).join(" "))
    card.hidden = false
    position()
  }

  document.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "touch" && (hovered = findLink(event.target))) {
      update()
    }
  })
  document.addEventListener("pointerout", (event) => {
    if (hovered === findLink(event.target) && hovered !== findLink(event.relatedTarget)) {
      hovered = undefined
      update()
    }
  })
  document.addEventListener("focusin", (event) => {
    focused = findLink(event.target)
    update()
  })
  document.addEventListener("focusout", () => {
    focused = undefined
    update()
  })
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hovered = focused = undefined
      update()
    }
  })
  window.addEventListener("resize", position)
  window.addEventListener("scroll", position, {capture: true, passive: true})
})()
