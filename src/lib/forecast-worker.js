import { computePasses } from './passes.js';

self.onmessage = ({ data }) => self.postMessage(computePasses(...data));
