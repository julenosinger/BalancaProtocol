'use strict'
// Only public, chain-pinned receipt origins. Never forward a request to an
// address supplied by a caller, a Location header or an upstream JSON object.
const hosts=Object.freeze({testnet:'testnet-explorer-api.elysium.kinetiq.xyz',mainnet:'explorer-api.elysium.kinetiq.xyz'})
function receiptURL(net,hash){
 if(!Object.hasOwn(hosts,net)||!/^0x[0-9a-f]{64}$/.test(hash))throw Error('INVALID_REQUEST')
 return 'https://'+hosts[net]+'/api?module=proxy&action=eth_getTransactionReceipt&txhash='+hash
}
module.exports={receiptURL}
