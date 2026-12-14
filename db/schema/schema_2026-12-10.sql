--
-- PostgreSQL database dump
--

\restrict GuvlCHvRPXcv1MHtccKLnwOwg1WDQEwpCjievMa5PxfY8eW8mNcyqPYp95ni3Yl

-- Dumped from database version 17.11
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin (
    admin_id integer NOT NULL,
    username character varying(50) NOT NULL,
    password_hash character varying(255) NOT NULL,
    full_name character varying(100) NOT NULL
);


--
-- Name: admin_admin_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.admin ALTER COLUMN admin_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.admin_admin_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: catalog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.catalog (
    catalog_id integer NOT NULL,
    category_id integer NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    file_url character varying(255),
    is_visible boolean DEFAULT true NOT NULL
);


--
-- Name: catalog_catalog_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.catalog ALTER COLUMN catalog_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.catalog_catalog_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: category; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.category (
    category_id integer NOT NULL,
    name character varying(100) NOT NULL
);


--
-- Name: category_category_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.category ALTER COLUMN category_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.category_category_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: contract; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contract (
    contract_id integer NOT NULL,
    quotation_id integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    file_url character varying(255) NOT NULL,
    signed_file_url character varying(255),
    signed_at timestamp with time zone
);


--
-- Name: contract_contract_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.contract ALTER COLUMN contract_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.contract_contract_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: customer; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer (
    customer_id integer NOT NULL,
    line_user_id character varying(50) NOT NULL,
    display_name character varying(100) NOT NULL,
    full_name character varying(100),
    phone character varying(10),
    address text,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    email character varying(100)
);


--
-- Name: customer_customer_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.customer ALTER COLUMN customer_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.customer_customer_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: invoice; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice (
    invoice_id integer NOT NULL,
    quotation_id integer NOT NULL,
    type character varying(20) NOT NULL,
    amount numeric(10,2) NOT NULL,
    due_date date NOT NULL,
    flowaccount_record_id bigint,
    flowaccount_serial character varying(50),
    CONSTRAINT invoice_type_check CHECK (((type)::text = ANY ((ARRAY['deposit'::character varying, 'balance'::character varying])::text[])))
);


--
-- Name: invoice_invoice_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.invoice ALTER COLUMN invoice_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.invoice_invoice_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: job; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.job (
    job_id integer NOT NULL,
    quotation_id integer NOT NULL,
    status character varying DEFAULT 'pending'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone
);


--
-- Name: job_job_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.job ALTER COLUMN job_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.job_job_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: job_schedule; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.job_schedule (
    schedule_id integer NOT NULL,
    job_id integer NOT NULL,
    technician_id integer NOT NULL,
    work_time timestamp with time zone NOT NULL
);


--
-- Name: job_schedule_schedule_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.job_schedule ALTER COLUMN schedule_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.job_schedule_schedule_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: payment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment (
    payment_id integer NOT NULL,
    invoice_id integer NOT NULL,
    admin_id integer,
    amount numeric(10,2) NOT NULL,
    qr_ref character varying(50),
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    pay_method character varying(20) NOT NULL,
    paid_at timestamp with time zone
);


--
-- Name: payment_payment_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.payment ALTER COLUMN payment_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.payment_payment_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: price_estimate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.price_estimate (
    estimate_id integer NOT NULL,
    customer_id integer NOT NULL,
    method character varying(20) NOT NULL,
    total_price numeric(10,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    set_count integer NOT NULL,
    is_contacted boolean DEFAULT false NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: price_estimate_estimate_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.price_estimate ALTER COLUMN estimate_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.price_estimate_estimate_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: price_estimate_item; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.price_estimate_item (
    item_id integer NOT NULL,
    estimate_id integer NOT NULL,
    product_id integer NOT NULL,
    width numeric(6,2) NOT NULL,
    height numeric(6,2) NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    room_name character varying(100)
);


--
-- Name: price_estimate_item_item_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.price_estimate_item ALTER COLUMN item_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.price_estimate_item_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: product; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product (
    product_id integer NOT NULL,
    catalog_id integer NOT NULL,
    name character varying(100) NOT NULL,
    base_price numeric(10,2) NOT NULL,
    price_unit character varying(20) NOT NULL,
    description jsonb DEFAULT '{}'::jsonb,
    image_url character varying(255),
    details jsonb DEFAULT '{}'::jsonb
);


--
-- Name: product_product_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.product ALTER COLUMN product_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.product_product_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: qna; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qna (
    qna_id integer NOT NULL,
    admin_id integer NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    is_visible boolean DEFAULT true NOT NULL
);


--
-- Name: qna_qna_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.qna ALTER COLUMN qna_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.qna_qna_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: quotation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quotation (
    quotation_id integer NOT NULL,
    estimate_id integer NOT NULL,
    admin_id integer NOT NULL,
    total_amount numeric(10,2) NOT NULL,
    deposit_amount numeric(10,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    confirmed_at timestamp with time zone,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    flowaccount_record_id bigint,
    flowaccount_serial character varying(50),
    set_count integer DEFAULT 1 NOT NULL
);


--
-- Name: quotation_item; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quotation_item (
    quotation_item_id integer NOT NULL,
    quotation_id integer NOT NULL,
    product_id integer NOT NULL,
    width numeric(6,2),
    height numeric(6,2),
    quantity integer DEFAULT 1 NOT NULL,
    unit_price numeric(10,2) NOT NULL,
    room_name character varying(100)
);


--
-- Name: quotation_item_quotation_item_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.quotation_item ALTER COLUMN quotation_item_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.quotation_item_quotation_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: quotation_quotation_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.quotation ALTER COLUMN quotation_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.quotation_quotation_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: receipt; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.receipt (
    receipt_id integer NOT NULL,
    payment_id integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    flowaccount_record_id bigint,
    flowaccount_serial character varying(50)
);


--
-- Name: receipt_receipt_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.receipt ALTER COLUMN receipt_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.receipt_receipt_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tax_invoice; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tax_invoice (
    tax_invoice_id integer NOT NULL,
    payment_id integer NOT NULL,
    tax_id character varying(13),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    flowaccount_record_id bigint,
    flowaccount_serial character varying(50)
);


--
-- Name: tax_invoice_tax_invoice_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tax_invoice ALTER COLUMN tax_invoice_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tax_invoice_tax_invoice_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: technician; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.technician (
    technician_id integer NOT NULL,
    name character varying(100) NOT NULL,
    phone character varying(10) NOT NULL,
    line_id character varying(50)
);


--
-- Name: technician_technician_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.technician ALTER COLUMN technician_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.technician_technician_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: vector_embedding; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vector_embedding (
    embedding_id integer NOT NULL,
    product_id integer NOT NULL,
    embedding_type character varying(20) NOT NULL,
    vector_data extensions.vector(1024) NOT NULL,
    CONSTRAINT vector_embedding_embedding_type_check CHECK (((embedding_type)::text = ANY ((ARRAY['image'::character varying, 'text'::character varying])::text[])))
);


--
-- Name: vector_embedding_embedding_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.vector_embedding ALTER COLUMN embedding_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.vector_embedding_embedding_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: admin admin_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin
    ADD CONSTRAINT admin_pkey PRIMARY KEY (admin_id);


--
-- Name: admin admin_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin
    ADD CONSTRAINT admin_username_key UNIQUE (username);


--
-- Name: catalog catalog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog
    ADD CONSTRAINT catalog_pkey PRIMARY KEY (catalog_id);


--
-- Name: category category_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category
    ADD CONSTRAINT category_pkey PRIMARY KEY (category_id);


--
-- Name: contract contract_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contract
    ADD CONSTRAINT contract_pkey PRIMARY KEY (contract_id);


--
-- Name: contract contract_quotation_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contract
    ADD CONSTRAINT contract_quotation_id_key UNIQUE (quotation_id);


--
-- Name: customer customer_line_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer
    ADD CONSTRAINT customer_line_user_id_key UNIQUE (line_user_id);


--
-- Name: customer customer_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer
    ADD CONSTRAINT customer_pkey PRIMARY KEY (customer_id);


--
-- Name: invoice invoice_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice
    ADD CONSTRAINT invoice_pkey PRIMARY KEY (invoice_id);


--
-- Name: invoice invoice_quotation_id_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice
    ADD CONSTRAINT invoice_quotation_id_type_key UNIQUE (quotation_id, type);


--
-- Name: job job_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job
    ADD CONSTRAINT job_pkey PRIMARY KEY (job_id);


--
-- Name: job job_quotation_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job
    ADD CONSTRAINT job_quotation_id_key UNIQUE (quotation_id);


--
-- Name: job_schedule job_schedule_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job_schedule
    ADD CONSTRAINT job_schedule_pkey PRIMARY KEY (schedule_id);


--
-- Name: payment payment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment
    ADD CONSTRAINT payment_pkey PRIMARY KEY (payment_id);


--
-- Name: price_estimate_item price_estimate_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_estimate_item
    ADD CONSTRAINT price_estimate_item_pkey PRIMARY KEY (item_id);


--
-- Name: price_estimate price_estimate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_estimate
    ADD CONSTRAINT price_estimate_pkey PRIMARY KEY (estimate_id);


--
-- Name: product product_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product
    ADD CONSTRAINT product_pkey PRIMARY KEY (product_id);


--
-- Name: qna qna_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qna
    ADD CONSTRAINT qna_pkey PRIMARY KEY (qna_id);


--
-- Name: quotation quotation_estimate_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation
    ADD CONSTRAINT quotation_estimate_id_key UNIQUE (estimate_id);


--
-- Name: quotation_item quotation_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation_item
    ADD CONSTRAINT quotation_item_pkey PRIMARY KEY (quotation_item_id);


--
-- Name: quotation quotation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation
    ADD CONSTRAINT quotation_pkey PRIMARY KEY (quotation_id);


--
-- Name: receipt receipt_payment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipt
    ADD CONSTRAINT receipt_payment_id_key UNIQUE (payment_id);


--
-- Name: receipt receipt_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipt
    ADD CONSTRAINT receipt_pkey PRIMARY KEY (receipt_id);


--
-- Name: tax_invoice tax_invoice_payment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tax_invoice
    ADD CONSTRAINT tax_invoice_payment_id_key UNIQUE (payment_id);


--
-- Name: tax_invoice tax_invoice_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tax_invoice
    ADD CONSTRAINT tax_invoice_pkey PRIMARY KEY (tax_invoice_id);


--
-- Name: technician technician_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.technician
    ADD CONSTRAINT technician_pkey PRIMARY KEY (technician_id);


--
-- Name: vector_embedding vector_embedding_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vector_embedding
    ADD CONSTRAINT vector_embedding_pkey PRIMARY KEY (embedding_id);


--
-- Name: catalog catalog_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog
    ADD CONSTRAINT catalog_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.category(category_id);


--
-- Name: contract contract_quotation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contract
    ADD CONSTRAINT contract_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES public.quotation(quotation_id);


--
-- Name: invoice invoice_quotation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice
    ADD CONSTRAINT invoice_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES public.quotation(quotation_id);


--
-- Name: job job_quotation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job
    ADD CONSTRAINT job_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES public.quotation(quotation_id);


--
-- Name: job_schedule job_schedule_job_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job_schedule
    ADD CONSTRAINT job_schedule_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.job(job_id) ON DELETE CASCADE;


--
-- Name: job_schedule job_schedule_technician_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job_schedule
    ADD CONSTRAINT job_schedule_technician_id_fkey FOREIGN KEY (technician_id) REFERENCES public.technician(technician_id);


--
-- Name: payment payment_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment
    ADD CONSTRAINT payment_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.admin(admin_id);


--
-- Name: payment payment_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment
    ADD CONSTRAINT payment_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoice(invoice_id);


--
-- Name: price_estimate price_estimate_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_estimate
    ADD CONSTRAINT price_estimate_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customer(customer_id);


--
-- Name: price_estimate_item price_estimate_item_estimate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_estimate_item
    ADD CONSTRAINT price_estimate_item_estimate_id_fkey FOREIGN KEY (estimate_id) REFERENCES public.price_estimate(estimate_id) ON DELETE CASCADE;


--
-- Name: price_estimate_item price_estimate_item_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_estimate_item
    ADD CONSTRAINT price_estimate_item_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.product(product_id);


--
-- Name: product product_catalog_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product
    ADD CONSTRAINT product_catalog_id_fkey FOREIGN KEY (catalog_id) REFERENCES public.catalog(catalog_id);


--
-- Name: qna qna_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qna
    ADD CONSTRAINT qna_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.admin(admin_id);


--
-- Name: quotation quotation_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation
    ADD CONSTRAINT quotation_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.admin(admin_id);


--
-- Name: quotation quotation_estimate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation
    ADD CONSTRAINT quotation_estimate_id_fkey FOREIGN KEY (estimate_id) REFERENCES public.price_estimate(estimate_id);


--
-- Name: quotation_item quotation_item_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation_item
    ADD CONSTRAINT quotation_item_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.product(product_id);


--
-- Name: quotation_item quotation_item_quotation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation_item
    ADD CONSTRAINT quotation_item_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES public.quotation(quotation_id) ON DELETE CASCADE;


--
-- Name: receipt receipt_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipt
    ADD CONSTRAINT receipt_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payment(payment_id);


--
-- Name: tax_invoice tax_invoice_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tax_invoice
    ADD CONSTRAINT tax_invoice_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payment(payment_id);


--
-- Name: vector_embedding vector_embedding_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vector_embedding
    ADD CONSTRAINT vector_embedding_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.product(product_id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict GuvlCHvRPXcv1MHtccKLnwOwg1WDQEwpCjievMa5PxfY8eW8mNcyqPYp95ni3Yl

