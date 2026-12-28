'use strict'
const fs=require('node:fs'),a=require('node:assert/strict'),{createHash}=require('node:crypto')
const {release,browser}=require('../../reports/prommx-2312a/RELEASE.json')
a.equal(release.id,'prommx-2312a-preview')
const hash=f=>createHash('sha256').update(fs.readFileSync(process.argv[2]+'/'+f)).digest('hex')
a.equal(hash('reader.js'),browser)
a.equal(hash('candidate.mjs'),release.modules['candidate.mjs'])
a.equal(hash('index.mjs'),release.modules['index.js'])
console.log('Rebuilt deployed modules and browser match',release.versions[0].version_id)
