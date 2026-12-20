'use strict'
// Selected at build time only. Past transaction senders remain tied to the original pins.
const base=require('../config.cjs')
module.exports=Object.freeze({...base,pins:base.postRotation,release:'phase11-post-rotation-readonly-1'})
