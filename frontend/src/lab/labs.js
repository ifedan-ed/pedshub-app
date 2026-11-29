/*
 * The labs, as the Reading page's library lists them: one root entry,
 * "Labs", with a row per lab. Kept here, beside the labs and apart from the
 * library's categories (which come from the server and also file
 * questions), so adding a lab is one line in this list and a route in
 * App.jsx. Names and addresses only: a lab's data loads when its page opens,
 * never with the library.
 */

/** The library's root entry for the labs. */
export const LABS_SHELF = Object.freeze({
  id: 'labs',
  name: 'Labs',
  items: Object.freeze([
    Object.freeze({ id: 'cardiology', name: 'Cardiology', to: '/lab/cardiology' }),
  ]),
})
