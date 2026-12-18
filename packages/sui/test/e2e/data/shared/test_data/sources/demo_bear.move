// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

module test_data::demo_bear;

use std::string::String;
use sui::package;

/// our demo struct.
public struct DemoBear has key, store {
    id: UID,
    name: String,
}

/// our OTW to claim the `Publisher`.
public struct DEMO_BEAR has drop {}

// Display V1 can no longer be created, so the Display for `DemoBear` is registered
// through `sui::display_registry` after publishing (see `setupDemoBearDisplayV2` in
// prePublish.ts), using the `Publisher` claimed here.
fun init(otw: DEMO_BEAR, ctx: &mut TxContext) {
    let publisher = package::claim(otw, ctx);

    // Keeps a framework-typed event emitted by this initializer, where the Display V1
    // setup used to emit them (see boars.move). The event query tests rely on the
    // events emitted on publish.
    let (policy, cap) = sui::transfer_policy::new<DemoBear>(&publisher, ctx);
    sui::transfer::public_share_object(policy);
    sui::transfer::public_transfer(cap, ctx.sender());

    sui::transfer::public_transfer(publisher, ctx.sender())
}

public fun new(name: String, ctx: &mut TxContext): DemoBear {
    DemoBear {
        id: object::new(ctx),
        name: name,
    }
}
