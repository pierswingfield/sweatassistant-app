// Child app guard: no outbound sockets; every listener is pinned to loopback.
'use strict';
const net=require('node:net');const deny=()=>{throw Error('outbound network forbidden')};net.connect=net.createConnection=net.Socket.prototype.connect=deny;global.fetch=async()=>deny();
const listen=net.Server.prototype.listen;net.Server.prototype.listen=function(...args){if(typeof args[0]==='number'||typeof args[0]==='string'&&/^\d+$/.test(args[0])){const port=Number(args[0]);const cb=args.find(x=>typeof x==='function');return listen.call(this,port,'127.0.0.1',cb)}throw Error('non-TCP listener forbidden')};
