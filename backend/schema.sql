CREATE TABLE IF NOT EXISTS runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    date date NOT NULL,
    distance_km numeric(9,3) NOT NULL CHECK (distance_km > 0),
    duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
    note text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS rewards (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    cost_km numeric(9,3) NOT NULL CHECK (cost_km > 0),
    redeemed boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS settings (
    id integer PRIMARY KEY CHECK (id = 1),
    game_enabled boolean NOT NULL DEFAULT true,
    spend_km boolean NOT NULL DEFAULT false
);

INSERT INTO settings (id) VALUES (1) ON CONFLICT DO NOTHING;
