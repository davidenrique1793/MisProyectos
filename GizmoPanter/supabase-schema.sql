-- =========================================================================
-- 🗄️ SCHEMA SUPABASE - ARENA PANTER
-- Ejecuta este SQL en el SQL Editor de tu dashboard de Supabase
-- Solo crea las tablas que no existan (IF NOT EXISTS)
-- =========================================================================

-- Tabla de encuestas (nombre + preguntas de cada cuestionario)
CREATE TABLE IF NOT EXISTS encuestas (
    id BIGSERIAL PRIMARY KEY,
    nombre_encuesta TEXT NOT NULL,
    preguntas JSONB NOT NULL,
    activa BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Tabla de misiones diarias / actividades
CREATE TABLE IF NOT EXISTS misiones_diarias (
    id BIGSERIAL PRIMARY KEY,
    tipo TEXT NOT NULL,
    titulo TEXT NOT NULL,
    recompensa_segundos INTEGER NOT NULL,
    dia_semana INTEGER NOT NULL,
    url_enlace TEXT,
    activa BOOLEAN DEFAULT true,
    es_repetible BOOLEAN DEFAULT false,
    fecha_inicio DATE,
    encuesta_id BIGINT REFERENCES encuestas(id)
);

-- Tabla de historial de misiones completadas por clientes
CREATE TABLE IF NOT EXISTS historial_misiones_clientes (
    id BIGSERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    mision_id INTEGER NOT NULL,
    fecha_completado DATE NOT NULL,
    respuestas_encuesta JSONB,
    foto_url_cloud TEXT,
    UNIQUE(user_id, mision_id, fecha_completado)
);

-- Tabla de noticias / banners
CREATE TABLE IF NOT EXISTS noticias (
    id BIGSERIAL PRIMARY KEY,
    titulo TEXT,
    contenido TEXT,
    imagen_url TEXT,
    categoria TEXT,
    activa BOOLEAN DEFAULT true,
    fecha_inicio TIMESTAMPTZ,
    fecha_fin TIMESTAMPTZ
);

-- Tabla de usuarios manager / administradores
CREATE TABLE IF NOT EXISTS usuarios_manager (
    id BIGSERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    rol TEXT DEFAULT 'SuperAdmin'
);
