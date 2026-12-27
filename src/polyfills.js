// Runtime polyfills for older iOS Safari (12 / 13). Syntax is lowered by the
// `safari12` build target in vite.config.js; these are the runtime APIs that
// esbuild cannot transpile. Every branch is skipped on modern browsers.

if (typeof globalThis === 'undefined') {
  try {
    window.globalThis = window
  } catch {
    /* ignore */
  }
}

if (typeof Promise.allSettled !== 'function') {
  Promise.allSettled = function allSettled(items) {
    return Promise.all(
      Array.from(items || []).map((item) =>
        Promise.resolve(item).then(
          (value) => ({ status: 'fulfilled', value }),
          (reason) => ({ status: 'rejected', reason })
        )
      )
    )
  }
}

if (typeof Object.fromEntries !== 'function') {
  Object.fromEntries = function fromEntries(entries) {
    const out = {}
    for (const [key, value] of entries || []) out[key] = value
    return out
  }
}

// iOS Safari throws on localStorage / sessionStorage when cookies and site data
// are blocked, and old private mode throws QuotaExceededError on write. Install
// an in-memory Storage stand-in only when the real one is unusable, so every
// screen keeps working instead of crashing on a single storage read/write.
const installStorageFallback = (name) => {
  let storage = null
  try {
    storage = window[name]
    const probe = '__gb_storage_probe__'
    storage.setItem(probe, '1')
    storage.removeItem(probe)
    return
  } catch {
    /* blocked / read-only — fall through to the in-memory stand-in */
  }

  const data = new Map()
  const memory = {
    get length() {
      return data.size
    },
    key(index) {
      return Array.from(data.keys())[index] || null
    },
    getItem(key) {
      const k = String(key)
      return data.has(k) ? data.get(k) : null
    },
    setItem(key, value) {
      data.set(String(key), String(value))
    },
    removeItem(key) {
      data.delete(String(key))
    },
    clear() {
      data.clear()
    },
  }

  try {
    Object.defineProperty(window, name, {
      configurable: true,
      get: () => memory,
    })
    return
  } catch {
    /* redefining the property failed — patch the prototype instead */
  }

  try {
    const proto = typeof Storage !== 'undefined' ? Storage.prototype : null
    if (!proto) return
    for (const method of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
      const original = proto[method]
      proto[method] = function patched(...args) {
        try {
          return original.apply(this, args)
        } catch {
          return memory[method](...args)
        }
      }
    }
  } catch {
    /* ignore */
  }
}

installStorageFallback('localStorage')
installStorageFallback('sessionStorage')

if (typeof String.prototype.matchAll !== 'function') {
  Object.defineProperty(String.prototype, 'matchAll', {
    configurable: true,
    writable: true,
    value: function matchAll(pattern) {
      const source = pattern instanceof RegExp ? pattern.source : String(pattern)
      const flags = pattern instanceof RegExp ? pattern.flags : ''
      const globalFlags = flags.includes('g') ? flags : `${flags}g`
      const re = new RegExp(source, globalFlags)
      const text = String(this)
      const matches = []
      let match = re.exec(text)
      while (match) {
        matches.push(match)
        if (match[0] === '') re.lastIndex += 1
        match = re.exec(text)
      }
      return matches[Symbol.iterator]()
    },
  })
}
