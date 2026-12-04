import { createContext } from 'react';

// Run status, validation issues and step numbers for the canvas nodes.
export const FlowContext = createContext({ statusMap: {}, issuesByNode: {}, order: {} });
