// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

/// A bear that is published without a Display.
/// Display V1 can no longer be created, so init only claims the Publisher. Tests are
/// responsible for registering a Display via display_registry, so the transition from
/// no Display to a registered one can be exercised.
module test_data::migration_bear;

use std::string::String;
use sui::package;

public struct MigrationBear has key, store {
    id: UID,
    name: String,
}

public struct MIGRATION_BEAR has drop {}

fun init(otw: MIGRATION_BEAR, ctx: &mut TxContext) {
    let publisher = package::claim(otw, ctx);

    // Keeps a framework-typed event emitted by this initializer, where the Display V1
    // setup used to emit them (see boars.move). The event query tests rely on the
    // events emitted on publish.
    let (policy, cap) = sui::transfer_policy::new<MigrationBear>(&publisher, ctx);
    sui::transfer::public_share_object(policy);
    sui::transfer::public_transfer(cap, ctx.sender());

    sui::transfer::public_transfer(publisher, ctx.sender());
}

public fun new(name: String, ctx: &mut TxContext): MigrationBear {
    MigrationBear {
        id: object::new(ctx),
        name,
    }
}
