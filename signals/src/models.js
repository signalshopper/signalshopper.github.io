// Made by tools/take_models.py from the engine's model registry. Do not edit: edit the engine, and run it again.
// The registry's public fields only, with its own field names. The models page and the model line read this file.
// It holds the models the models page shows, and no other.

const freeze = (value) => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

export const ORDER = freeze(["rough-bergomi", "engine-forecast", "rough-volatility-forecast", "rough-bergomi-conditional"]);

export const MODELS = freeze({
  "rough-bergomi": {
    "id": "rough-bergomi",
    "kind": "pricer",
    "name": "Rough Bergomi",
    "what": [
      "A model of how a price and its volatility move together, in which volatility is rough: it changes more jaggedly from one moment to the next than in the older models.",
      "It is handed a volatility for each day up to an option's expiry, and three numbers: how rough volatility is, how strongly it moves, and how far it moves against the price.",
      "It gives each option a price by drawing many paths the price could take and averaging what the option pays at expiry."
    ],
    "paper": {
      "authors": [
        "Christian Bayer",
        "Peter Friz",
        "Jim Gatheral"
      ],
      "title": "Pricing under rough volatility",
      "year": 2016,
      "journal": "Quantitative Finance 16(6), pages 887 to 904",
      "link": "https://doi.org/10.1080/14697688.2015.1099717"
    },
    "prices": "Calls and puts on a share, a fund or an index, expiring 1 to 31 days out, as options that cannot be exercised before they expire. Every price comes with the error of its simulation.",
    "refuses": "A Hurst exponent that is not between 0 and 0.5, a correlation of -1 or below or of 1 or above, a variance that is not above zero, and an expiry with no trading day left. Interest and dividends are left out of the simulated price.",
    "notFor": [
      "The right to exercise early: an option on a share or a fund has it, and the model prices it as if it had not.",
      "Expiries beyond a month and options that expire the same day: the engine prices neither.",
      "Telling what to buy or sell. A gap between the model's price and the market's says the two differ, and nothing here measures which is right.",
      "Published studies question whether volatility is rough at all, and find that rough models fit option markets no better than older ones. The model card lists them."
    ]
  },
  "engine-forecast": {
    "id": "engine-forecast",
    "kind": "forecast",
    "name": "The engine's volatility forecast",
    "what": [
      "A forecast of a symbol's volatility for each of the next 30 trading days, learnt from the symbol's own history.",
      "A tree model learns one step, tomorrow's volatility from the last 100 days of volatility and of its other inputs, and is run 30 times, each answer fed back in as if it had happened.",
      "It is fitted again every 40 trading days, and its error is measured on 30 days held back from it."
    ],
    "paper": null,
    "source": "The engine's own. Its model and settings are those of the system the engine replaced: gradient-boosted trees, from the scikit-learn library. No paper is its source.",
    "prices": "The volatility of one symbol's trading session on each of the next 30 trading days, which the pricing model is handed.",
    "refuses": "A symbol whose history is too short to fit on.",
    "notFor": [
      "It has not beaten guesses that cost nothing, such as the plain average of the last 30 days, on the history it was tried on. The nightly run that publishes asks for this one. A run that is asked for no forecast prices on the forecast of the paper \"Volatility is rough\".",
      "To look ahead it needs its inputs for days that have not happened, and takes the last 30 days' as if they were the next 30.",
      "It forecasts volatility, never the direction of a price."
    ]
  },
  "rough-volatility-forecast": {
    "id": "rough-volatility-forecast",
    "kind": "forecast",
    "name": "The forecast of the paper \"Volatility is rough\"",
    "what": [
      "A forecast of a symbol's volatility for each of the next 30 trading days, by a formula from a published paper.",
      "Each day's forecast is a weighted average of the symbol's own past volatility, where the newest days weigh most and the weights fade with age.",
      "Two numbers are fitted: the Hurst exponent, which says how rough the symbol's volatility has been, and the volatility of volatility, which says how far it moves."
    ],
    "paper": {
      "authors": [
        "Jim Gatheral",
        "Thibault Jaisson",
        "Mathieu Rosenbaum"
      ],
      "title": "Volatility is rough",
      "year": 2018,
      "journal": "Quantitative Finance 18(6), pages 933 to 949",
      "link": "https://doi.org/10.1080/14697688.2017.1393551",
      "preprint": "https://arxiv.org/abs/1410.3394"
    },
    "prices": "The volatility of one symbol's trading session on each of the next 30 trading days, which the pricing model is handed.",
    "refuses": "A history with no day of volatility above zero, and one too short to read the Hurst exponent from.",
    "notFor": [
      "It reads nothing but past volatility: no option price, no news and no date to come moves it.",
      "It has not been shown to beat every guess that costs nothing. The model card says where what was measured is written.",
      "The Hurst exponent it is handed is read from daily figures, and published studies find that such a reading comes out low whatever the truth is. The model card lists them.",
      "It forecasts volatility, never the direction of a price."
    ]
  },
  "rough-bergomi-conditional": {
    "id": "rough-bergomi-conditional",
    "kind": "accelerator",
    "name": "Rough Bergomi, conditional simulation",
    "what": [
      "A way to the Rough Bergomi model's own prices with far less random error.",
      "It simulates only the part of the model that moves volatility, and prices what is left of each path exactly, by the Black-Scholes formula.",
      "It is the same model on the same time grid as the plain simulation, and a test holds its prices to the plain simulation's."
    ],
    "paper": null,
    "source": "The engine's own way of working out the prices of the model of \"Pricing under rough volatility\". The code names no paper for the method.",
    "prices": "What Rough Bergomi prices: calls and puts that cannot be exercised before they expire, each with the error of its simulation.",
    "refuses": "What Rough Bergomi refuses, and fewer than two simulated paths.",
    "notFor": [
      "Anything Rough Bergomi is not good for: it is a way of working the same prices out, and not another model.",
      "It has less random error, and not none."
    ],
    "speeds": "rough-bergomi"
  }
});
