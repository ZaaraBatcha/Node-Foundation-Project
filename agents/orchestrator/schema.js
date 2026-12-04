// The shape the orchestrator must return, as a schema Gemini is constrained to.
//
// The model cannot emit an unknown label or a missing field: the API rejects it
// before we ever see it. Our own validation (validate.js) then checks the things a
// schema cannot express — that ids exist, and that no item was left out.
//
const { Type } = require('@google/genai')

const LABELS = ['urgent', 'needs attention', 'handled']

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: {
            type: Type.STRING,
            description: "The item's id, copied exactly from the input.",
          },
          label: {
            type: Type.STRING,
            enum: LABELS,
            description: 'Exactly one of the three labels.',
          },
          reason: {
            type: Type.STRING,
            description:
              'One short sentence naming the factor used: the deadline, the workload or the status.',
          },
        },
        required: ['id', 'label', 'reason'],
        propertyOrdering: ['id', 'label', 'reason'],
      },
    },
  },
  required: ['items'],
  propertyOrdering: ['items'],
}

module.exports = { RESPONSE_SCHEMA, LABELS }
