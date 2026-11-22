-- Remove os dados persistidos exclusivamente pelo antigo laboratório Prometheus.
-- Execute uma única vez no D1 remoto após publicar a versão sem Prometheus.
PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS prometheus_messages;
DROP TABLE IF EXISTS prometheus_proposals;
DROP TABLE IF EXISTS prometheus_observations;
DROP TABLE IF EXISTS prometheus_self_model;
DROP TABLE IF EXISTS prometheus_sessions;
